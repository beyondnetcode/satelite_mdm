using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Una petición HTTP de prueba; sin portador explícito usa uno válido.</summary>
public sealed record Call(HttpMethod Method, string Url)
{
    public object? Body { get; init; }

    public string? IfMatch { get; init; }

    public string? IfNoneMatch { get; init; }

    /// <summary>Portador explícito (p. ej. uno de audiencia errónea). Nulo: el válido.</summary>
    public string? Token { get; init; }

    public bool Anonymous { get; init; }

    /// <summary>Valor de <c>X-Branch-Id</c>, que la API ignora (solo para probarlo). Nulo: sin cabecera.</summary>
    public string? Branch { get; init; }
}

/// <summary>Una escritura sobre un socio: método, sufijo de la ruta y cuerpo opcional.</summary>
public sealed record Step(HttpMethod Method, string Suffix, object? Body = null);

/// <summary>Un socio creado por la prueba, con la última versión (ETag) que se le conoce.</summary>
public sealed class Partner(Guid id, string code, string ruc)
{
    public Guid Id { get; } = id;

    public string Code { get; } = code;

    public string Ruc { get; } = ruc;

    public long Version { get; set; } = 1;

    public string Url => $"/api/v1/parties/{Id}";

    public string SitesUrl => Url + "/establishments";
}

/// <summary>
/// Base de las pruebas extremo a extremo: HTTP real contra la API completa, SQL Server en contenedor y JWT
/// RS256 de prueba. Sin Docker, cada prueba se salta con el motivo (<see cref="RequireApi"/>).
/// </summary>
public abstract class EndToEndTestBase(MdmApiFixture fixture) : IDisposable
{
    /// <summary>Cuánto se espera a un proceso en segundo plano: más de los 30 segundos que puede dormir tras fallar varias veces seguidas (G-816).</summary>
    protected static readonly TimeSpan BackgroundPatience = TimeSpan.FromSeconds(90);

    protected const string ProblemJson = "application/problem+json";
    protected const string PartiesUrl = "/api/v1/parties";

    private static int _sequence = Random.Shared.Next(10_000_000, 80_000_000);

    private HttpClient? _client;

    protected MdmApiFixture Fixture { get; } = fixture;

    /// <summary>Sufijo único por prueba: la base se comparte dentro de la colección.</summary>
    protected string Unique { get; } = Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();

    protected static CancellationToken Ct => TestContext.Current.CancellationToken;

    protected string NewCode(string prefix = "S") => $"{prefix}{Unique}";

    protected void RequireApi() => Assert.SkipUnless(Fixture.IsAvailable, Fixture.UnavailableReason);

    protected HttpClient Client => _client ??= TrafficRecorder.CreateClient(Fixture.Factory);

    /// <summary>Desde aquí, las peticiones van a esta variante de la API (otra configuración, la misma base).</summary>
    protected void UseApi(WebApplicationFactory<Program> factory)
    {
        _client?.Dispose();
        _client = TrafficRecorder.CreateClient(factory);
    }

    protected async Task<HttpResponseMessage> SendAsync(Call call)
    {
        ArgumentNullException.ThrowIfNull(call);
        using var request = new HttpRequestMessage(call.Method, new Uri(call.Url, UriKind.Relative));
        if (!call.Anonymous)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", call.Token ?? Fixture.IssueToken());
        }

        if (call.IfMatch is not null)
        {
            request.Headers.TryAddWithoutValidation("If-Match", call.IfMatch);
        }

        if (call.IfNoneMatch is not null)
        {
            request.Headers.TryAddWithoutValidation("If-None-Match", call.IfNoneMatch);
        }

        if (call.Branch is not null)
        {
            request.Headers.TryAddWithoutValidation("X-Branch-Id", call.Branch);
        }

        if (call.Body is not null)
        {
            request.Content = JsonContent.Create(call.Body);
        }

        return await Client.SendAsync(request, Ct);
    }

    protected static string Quote(long version) => "\"" + version.ToString(CultureInfo.InvariantCulture) + "\"";

    protected static long VersionOf(HttpResponseMessage response)
    {
        var tag = response.Headers.ETag?.Tag;
        tag.Should().NotBeNull("toda respuesta correcta de lectura o escritura lleva ETag");
        return long.Parse(tag!.Trim('"'), CultureInfo.InvariantCulture);
    }

    protected static async Task<JsonElement> JsonOf(HttpResponseMessage response)
    {
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        return doc.RootElement.Clone();
    }

    /// <summary>Un RUC con dígito verificador correcto, distinto en cada llamada.</summary>
    protected static string NewRuc()
    {
        int[] weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
        var body = "20" + Interlocked.Increment(ref _sequence).ToString("D8", CultureInfo.InvariantCulture);
        var digit = (11 - (weights.Select((w, i) => w * (body[i] - '0')).Sum() % 11)) % 10;
        return body + digit.ToString(CultureInfo.InvariantCulture);
    }

    /// <summary>Cuerpo del alta de una organización con su RUC y sus roles.</summary>
    protected static object PartyBody(string code, string ruc, params object[] roles) => new
    {
        type = "ORGANIZATION",
        code,
        legalName = "Compañía " + code,
        primaryIdentifier = new { countryCode = "PE", schemeCode = "PE-RUC", value = ruc, validFrom = "2020-01-01" },
        roles,
    };

    /// <summary>Da de alta un socio (201).</summary>
    protected async Task<Partner> CreatePartnerAsync(string? code = null, params object[] roles)
    {
        code ??= NewCode();
        var ruc = NewRuc();
        using var response = await SendAsync(new Call(HttpMethod.Post, PartiesUrl) { Body = PartyBody(code, ruc, roles) });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var id = (await JsonOf(response)).GetProperty("id").GetGuid();
        response.Headers.Location!.ToString().Should().Be($"{PartiesUrl}/{id}");
        return new Partner(id, code, ruc);
    }

    /// <summary>Escribe con el <c>If-Match</c> vigente del socio y, si tiene éxito, adopta el nuevo ETag, que es el siguiente.</summary>
    protected async Task<HttpResponseMessage> WriteAsync(Partner partner, Step step)
    {
        ArgumentNullException.ThrowIfNull(partner);
        ArgumentNullException.ThrowIfNull(step);
        var response = await SendAsync(new Call(step.Method, partner.Url + step.Suffix) { Body = step.Body, IfMatch = Quote(partner.Version) });
        if (response.IsSuccessStatusCode)
        {
            VersionOf(response).Should().Be(partner.Version + 1);
            partner.Version++;
        }

        return response;
    }

    /// <summary>Escritura que debe salir bien (204).</summary>
    protected async Task ActAsync(Partner partner, Step step)
    {
        using var response = await WriteAsync(partner, step);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
    }

    /// <summary>Una sede en un país sin escalera de niveles: su dirección se escribe con textos.</summary>
    protected static object SiteBody(string code, string? name = null) => new
    {
        code,
        kindCode = "BRANCH",
        name = name ?? "Sede " + code,
        address = new { line1 = "Rua Um", countryCode = "BR", localityText = "Santos", administrativeAreaText = "São Paulo" },
    };

    /// <summary>Abre una sede (201) y devuelve su identificador.</summary>
    protected async Task<Guid> AddSiteAsync(Partner partner, string code)
    {
        using var response = await WriteAsync(partner, new Step(HttpMethod.Post, "/establishments", SiteBody(code)));
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await JsonOf(response)).GetProperty("id").GetGuid();
    }

    /// <summary>
    /// Asientos de auditoría de un socio, en orden. Se lee fuera de una petición, sin tenant: por eso
    /// se ignora el filtro global (solo en la prueba; la API no expone la lectura de la pista).
    /// </summary>
    protected async Task<IReadOnlyList<AuditEntryRecord>> AuditTrailOfAsync(Partner partner)
    {
        ArgumentNullException.ThrowIfNull(partner);
        using var scope = Fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        return await context.AuditEntries.IgnoreQueryFilters().AsNoTracking()
            .Where(a => a.OrganizationId == partner.Id)
            .OrderBy(a => a.OccurredAt).ThenBy(a => a.Action)
            .ToListAsync(Ct);
    }

    /// <summary>El socio tal como está en la base, sin filtro de tenant (solo para comprobar que sigue intacto).</summary>
    protected async Task<PartyRecord?> StoredPartyAsync(Guid id)
    {
        using var scope = Fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        return await context.Parties.IgnoreQueryFilters().AsNoTracking().Include(p => p.Establishments).SingleOrDefaultAsync(p => p.Id == id, Ct);
    }

    /// <summary>La respuesta es un Problem Details con el estado y el <c>code</c> indicados.</summary>
    protected static async Task ShouldBeProblemAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        ArgumentNullException.ThrowIfNull(response);
        var text = await response.Content.ReadAsStringAsync(Ct);
        response.StatusCode.Should().Be(status, text);
        response.Content.Headers.ContentType?.MediaType.Should().Be(ProblemJson, text);
        using var doc = JsonDocument.Parse(text);
        doc.RootElement.GetProperty("code").GetString().Should().Be(code, text);
        doc.RootElement.GetProperty("status").GetInt32().Should().Be((int)status);
    }

    /// <summary>Intenta una escritura con el ETag vigente y verifica el 409 con el <c>code</c> esperado.</summary>
    protected async Task ShouldConflictAsync(Partner partner, Step step, string code)
    {
        using var response = await WriteAsync(partner, step);
        await ShouldBeProblemAsync(response, HttpStatusCode.Conflict, code);
    }

    public void Dispose()
    {
        Dispose(disposing: true);
        GC.SuppressFinalize(this);
    }

    protected virtual void Dispose(bool disposing)
    {
        if (disposing)
        {
            _client?.Dispose();
        }
    }
}

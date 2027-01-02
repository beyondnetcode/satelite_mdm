using System.Diagnostics;
using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// Las escrituras que esperan su turno (D-130) por HTTP real y contra SQL Server: cuál va antes, qué ve la que esperó y qué responde la que no lo
/// obtuvo. Las categorías y las unidades son propias de cada prueba; las de la carga inicial no cambian.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class TurnsE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Services = "/api/v1/services";
    private const string Categories = "/api/v1/catalogs/service-categories";
    private const string Units = "/api/v1/catalogs/units-of-measure";
    private const string Affectations = "/api/v1/catalogs/tax-affectation-types";
    private const string Locations = "/api/v1/locations";

    private string InternalToken => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.InternalTenant.ToString() });

    /// <summary>Un código de catálogo propio de esta prueba.</summary>
    private string Own => "QQ" + Unique[..6];

    private Call Internal(HttpMethod method, string url, object? body = null) => new(method, url) { Body = body, Token = InternalToken };

    private Call Deactivate(string url) => Internal(HttpMethod.Post, url + "/deactivate") with { IfMatch = Quote(1) };

    private async Task<JsonElement> CreatedAsync(Call call)
    {
        using var response = await SendAsync(call);
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return await JsonOf(response);
    }

    /// <summary>Una categoría y una unidad activas, con el mismo código.</summary>
    private async Task CatalogsAsync()
    {
        await CreatedAsync(Internal(HttpMethod.Post, Categories, new { code = Own, name = "Prueba", active = true }));
        await CreatedAsync(Internal(HttpMethod.Post, Units, new { code = Own, name = "Prueba", dimension = "mass", active = true }));
    }

    private object Draft(string code, string category, string unit) => new
    {
        code = code + Unique, name = "Flete", categoryCode = category, unitOfMeasureCode = unit, validFrom = "2026-01-01",
        usages = new[] { new { kind = "SALE", taxTreatments = new[] { new { countryCode = "PE", taxAffectationTypeCode = "PE-10", validFrom = "2026-01-01" } } } },
    };

    private async Task<Call> RequestActivationAsync(object draft)
    {
        var created = await CreatedAsync(new Call(HttpMethod.Post, Services) { Body = draft });
        return new Call(HttpMethod.Post, $"{Services}/{created.GetProperty("id").GetGuid()}/activation-request") { IfMatch = Quote(created.GetProperty("version").GetInt64()) };
    }

    private async Task<Guid> LocationAsync(string suffix) => (await CreatedAsync(new Call(HttpMethod.Post, Locations)
    {
        Body = new { code = Unique + suffix, name = "Patio", locationTypeCode = "WAREHOUSE", countryCode = "BR", address = new { line1 = "Rua Um", localityText = "Santos" } },
    })).GetProperty("id").GetGuid();

    /// <summary>Con fecha de fin: el índice único de la base solo impide dos abiertos iguales.</summary>
    private Call Identify(Guid location, string from = "2026-01-01") => new(HttpMethod.Post, $"{Locations}/{location}/identifiers")
    {
        Body = new { scheme = "INTERNAL", value = "PAT-" + Unique, validFrom = from, validTo = "2026-12-31" }, IfMatch = Quote(1),
    };

    private async Task WithDatabaseAsync(Func<MdmDbContext, Task> work)
    {
        await using var scope = Fixture.Factory.Services.CreateAsyncScope();
        await work(scope.ServiceProvider.GetRequiredService<MdmDbContext>());
    }

    private static async Task<SessionLock> TakeAsync(MdmDbContext db, string name) =>
        await SessionLock.TryAcquireAsync(db, name, Ct) ?? throw new InvalidOperationException($"Alguien tiene '{name}'.");

    /// <summary>Un servicio que esperó a que se desactivara lo que usa decide con lo nuevo: no se publica (G-785).</summary>
    [Theory]
    [InlineData(true, "category_inactive")]
    [InlineData(false, "unit_of_measure_inactive")]
    public async Task Activar_espera_a_quien_desactiva_la_categoria_o_la_unidad_y_ve_el_cambio(bool isCategory, string requirement)
    {
        RequireApi();
        await CatalogsAsync();
        var call = await RequestActivationAsync(isCategory ? Draft("E", Own, "DAY") : Draft("E", "TRANSPORT", Own));

        await WithDatabaseAsync(async db =>
        {
            var turn = await TakeAsync(db, SessionLock.ServiceCatalogs);
            var requesting = SendAsync(call);
            await Task.Delay(500, Ct);
            requesting.IsCompleted.Should().BeFalse("espera a quien mantiene el catálogo");
            _ = isCategory
                ? await db.ServiceCategories.Where(c => c.Code == Own).ExecuteUpdateAsync(s => s.SetProperty(c => c.IsActive, false), Ct)
                : await db.UnitsOfMeasure.Where(u => u.Code == Own).ExecuteUpdateAsync(s => s.SetProperty(u => u.IsActive, false), Ct);
            await turn.DisposeAsync();

            using var response = await requesting;
            await ShouldBeProblemAsync(response, HttpStatusCode.Conflict, "service.activation.requirements_unmet");
            (await JsonOf(response)).GetProperty("unmetRequirements").EnumerateArray().Select(r => r.GetString()).Should().Equal(requirement);
        });
    }

    [Theory]
    [InlineData(Categories)]
    [InlineData(Units)]
    public async Task Desactivar_una_categoria_o_una_unidad_espera_al_servicio_que_se_esta_guardando(string catalog)
    {
        RequireApi();
        await CatalogsAsync();

        await WithDatabaseAsync(async db =>
        {
            var saving = await SessionLock.WaitSharedAsync(db, SessionLock.ServiceCatalogs, Ct);
            var deactivating = SendAsync(Deactivate($"{catalog}/{Own}"));
            await Task.Delay(500, Ct);
            deactivating.IsCompleted.Should().BeFalse("el servicio aún no ha terminado de guardarse");
            await saving.DisposeAsync();

            using var response = await deactivating;
            response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
        });
    }

    /// <summary>Todos a la vez, muchas veces: nadie se queda sin turno ni acaba en un interbloqueo.</summary>
    [Fact]
    public async Task Desactivar_los_tres_catalogos_mientras_se_publican_servicios_que_los_usan_no_se_interbloquea()
    {
        RequireApi();
        await CatalogsAsync();
        var tax = "BO-" + Unique[..4];
        await CreatedAsync(Internal(HttpMethod.Post, Affectations, new { code = tax, countryCode = "BO", officialCode = Unique[..4], name = "Afecto", active = true }));
        var requests = new List<Call>();
        for (var i = 0; i < 12; i++)
        {
            requests.Add(await RequestActivationAsync(Draft($"M{i}X", Own, Own)));
        }

        Call[] changes = [Deactivate($"{Categories}/{Own}"), Deactivate($"{Units}/{Own}"), Deactivate($"{Affectations}/BO/{tax}")];
        var responses = await Task.WhenAll(requests.Take(6).Concat(changes).Concat(requests.Skip(6)).Select(SendAsync));

        responses.Select(r => r.StatusCode).Should().OnlyContain(s => s == HttpStatusCode.NoContent || s == HttpStatusCode.Conflict);
        responses.Skip(6).Take(3).Should().OnlyContain(r => r.StatusCode == HttpStatusCode.NoContent, "desactivar no lo impide que se use");
        Array.ForEach(responses, r => r.Dispose());
        using var late = await SendAsync(await LateAsync(requests, responses));
        await ShouldBeProblemAsync(late, HttpStatusCode.Conflict, "service.activation.requirements_unmet");
    }

    /// <summary>Uno de los que se rechazaron; si todos llegaron antes, uno de ellos se retira y se vuelve a pedir.</summary>
    private async Task<Call> LateAsync(List<Call> requests, HttpResponseMessage[] responses)
    {
        var ofServices = responses.Take(6).Concat(responses.Skip(9)).ToList();
        var refused = ofServices.FindIndex(r => r.StatusCode == HttpStatusCode.Conflict);
        if (refused >= 0)
        {
            return requests[refused];
        }

        using var withdrawn = await SendAsync(requests[0] with { Method = HttpMethod.Delete, IfMatch = Quote(VersionOf(ofServices[0])) });
        withdrawn.StatusCode.Should().Be(HttpStatusCode.NoContent, await withdrawn.Content.ReadAsStringAsync(Ct));
        return requests[0] with { IfMatch = Quote(VersionOf(withdrawn)) };
    }

    /// <summary>G-794: con fecha de fin, la base no lo impedía y entraban los dos.</summary>
    [Fact]
    public async Task Dos_altas_a_la_vez_del_mismo_identificador_en_ubicaciones_distintas_dejan_una_sola()
    {
        RequireApi();
        var places = new List<Guid>();
        foreach (var suffix in new[] { "A", "B", "C", "D", "E", "F" })
        {
            places.Add(await LocationAsync(suffix));
        }

        var responses = await Task.WhenAll(places.Select(p => SendAsync(Identify(p))));

        responses.Select(r => r.StatusCode).Order().Should().Equal([HttpStatusCode.Created, .. Enumerable.Repeat(HttpStatusCode.Conflict, 5)]);
        foreach (var refused in responses.Where(r => r.StatusCode == HttpStatusCode.Conflict))
        {
            await ShouldBeProblemAsync(refused, HttpStatusCode.Conflict, "location.identifier.duplicate");
        }

        Array.ForEach(responses, r => r.Dispose());
    }

    /// <summary>
    /// G-789: agotar la espera respondía un 500. Se prueban a la vez todas las escrituras que esperan, que comparten los diez segundos; al soltar
    /// los turnos, las mismas peticiones valen: no se había guardado nada.
    /// </summary>
    [Fact]
    public async Task Quien_no_obtiene_su_turno_recibe_un_503_con_cuando_reintentar_y_no_guarda_nada()
    {
        RequireApi();
        await CatalogsAsync();
        var (request, identify) = (await RequestActivationAsync(Draft("T", "TRANSPORT", "DAY")), Identify(await LocationAsync("T")));
        var (from, to) = (await CreatePartnerAsync(Unique + "M"), await CreatePartnerAsync(Unique + "F"));
        using var resolved = await SendAsync(new Call(HttpMethod.Get, "/api/v1/geo/places/resolve?value=070101"));
        var place = (await JsonOf(resolved)).GetProperty("place").GetProperty("id").GetGuid();
        var none = Array.Empty<string>();
        Call[] calls =
        [
            request,
            new(HttpMethod.Post, Services) { Body = Draft("N", "TRANSPORT", "DAY") },
            Deactivate($"{Categories}/{Own}"),
            Deactivate($"{Units}/{Own}"),
            Deactivate($"{Affectations}/PE/PE-10"),
            identify,
            Deactivate($"/api/v1/geo/places/{place}"),
            new(HttpMethod.Post, "/api/v1/party-relationships") { Body = new { fromPartyId = from.Id, toPartyId = to.Id, kindCode = "PARENT_OF" } },
            Internal(HttpMethod.Put, "/api/v1/catalogs/relationship-kinds/AGENT_OF/role-rules", new { fromRoleTypeCodes = none, toRoleTypeCodes = none }) with { IfMatch = Quote(1) },
        ];

        await WithDatabaseAsync(async db =>
        {
            string[] names =
            [
                SessionLock.ServiceCatalogs, SessionLock.LocationIdentifiersOf(TestJwtIssuer.TenantA), SessionLock.PlaceTree,
                SessionLock.RelationshipsOf(TestJwtIssuer.TenantA), SessionLock.RulesOf("AGENT_OF"),
            ];
            var turns = new List<SessionLock>();
            foreach (var name in names)
            {
                turns.Add(await TakeAsync(db, name));
            }

            var responses = await Task.WhenAll(calls.Select(SendAsync));
            foreach (var turn in turns)
            {
                await turn.DisposeAsync();
            }

            foreach (var response in responses)
            {
                await ShouldBeProblemAsync(response, HttpStatusCode.ServiceUnavailable, "server.busy");
                response.Headers.RetryAfter!.Delta.Should().Be(TimeSpan.FromSeconds(5));
                response.Dispose();
            }
        });

        foreach (var (retried, status) in new[] { (calls[0], HttpStatusCode.NoContent), (calls[1], HttpStatusCode.Created), (calls[2], HttpStatusCode.NoContent), (calls[5], HttpStatusCode.Created) })
        {
            using var response = await SendAsync(retried);
            response.StatusCode.Should().Be(status, await response.Content.ReadAsStringAsync(Ct));
        }
    }

    /// <summary>
    /// El alta de una relación espera dos turnos y reparte entre ellos los mismos diez segundos: aquí obtiene el primero a los seis y el segundo no
    /// llega. La web corta a los quince por omisión. Al responder suelta el que tenía.
    /// </summary>
    [Fact]
    public async Task Una_relacion_que_espera_sus_dos_turnos_responde_503_antes_de_que_la_web_corte()
    {
        RequireApi();
        var (from, to) = (await CreatePartnerAsync(Unique + "M"), await CreatePartnerAsync(Unique + "F"));
        var ofTenant = SessionLock.RelationshipsOf(TestJwtIssuer.TenantA);

        await WithDatabaseAsync(async db =>
        {
            var tenant = await TakeAsync(db, ofTenant);
            await using var rules = await TakeAsync(db, SessionLock.RulesOf("PARENT_OF"));
            var started = Stopwatch.GetTimestamp();
            var starting = SendAsync(new Call(HttpMethod.Post, "/api/v1/party-relationships") { Body = new { fromPartyId = from.Id, toPartyId = to.Id, kindCode = "PARENT_OF" } });
            await Task.Delay(TimeSpan.FromSeconds(6), Ct);
            starting.IsCompleted.Should().BeFalse("espera el turno del tenant");
            await tenant.DisposeAsync();

            using var response = await starting;
            var waited = Stopwatch.GetElapsedTime(started);

            await ShouldBeProblemAsync(response, HttpStatusCode.ServiceUnavailable, "server.busy");
            waited.Should().BeGreaterThan(TimeSpan.FromSeconds(9), "el segundo turno espera lo que queda").And.BeLessThan(TimeSpan.FromSeconds(14));
            await (await TakeAsync(db, ofTenant)).DisposeAsync();
        });
    }

    /// <summary>El turno de los identificadores es de cada tenant: uno no hace esperar a otro.</summary>
    [Fact]
    public async Task El_turno_de_los_identificadores_de_un_tenant_no_hace_esperar_a_otro()
    {
        RequireApi();
        var place = await LocationAsync("Z");

        await WithDatabaseAsync(async db =>
        {
            await using var ofB = await TakeAsync(db, SessionLock.LocationIdentifiersOf(TestJwtIssuer.TenantB));
            using var response = await SendAsync(Identify(place)).WaitAsync(TimeSpan.FromSeconds(10), Ct);
            response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        });
    }
}

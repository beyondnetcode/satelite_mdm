using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// CO-01, CO-03, RS-01 a RS-04 y SC-02 de extremo a extremo (D-068): lo que publican, sus precondiciones y que solo el
/// tenant interno cambia un dato de la plataforma (D-069).
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class ReferenceDataE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string CountriesUrl = "/api/v1/geo/countries";
    private const string SettingsUrl = "/api/v1/catalogs/regional-settings";
    private const string CurrenciesUrl = "/api/v1/catalogs/currencies";
    private const string UnitsUrl = "/api/v1/catalogs/units-of-measure";

    /// <summary>Valor de <c>If-None-Match</c> que declara; cualquier otra precondición es un <c>If-Match</c>.</summary>
    private const string Declare = "*";

    private static readonly RegionBody Body = new(["EUR", "USD"], ["Europe/Madrid"], "es-ES", "metric", 1, "h23");

    [Fact]
    public async Task RS_04_lista_las_monedas_por_codigo_y_sin_las_inactivas()
    {
        RequireApi();

        var items = await ItemsOfAsync(CurrenciesUrl);
        var all = await ItemsOfAsync(CurrenciesUrl + "?includeInactive=true");

        items.Select(CodeOf).Should().BeInAscendingOrder().And.NotContain("PAB");
        all.Select(CodeOf).Should().Contain("PAB");
        var chile = items.Single(c => CodeOf(c) == "CLP");
        chile.GetProperty("numericCode").GetString().Should().Be("152");
        chile.GetProperty("minorUnits").GetInt32().Should().Be(0);
    }

    [Fact]
    public async Task SC_02_publica_la_equivalencia_como_texto_decimal_y_sin_inventar_auditoria()
    {
        RequireApi();

        var units = await ItemsOfAsync(UnitsUrl + "?includeInactive=true");

        var foot = units.Single(u => CodeOf(u) == "CUBIC_FOOT");
        foot.GetProperty("conversion").GetProperty("factor").GetString().Should().Be("0.028316846592");
        foot.GetProperty("measurementSystem").GetString().Should().Be("imperial");
        foot.GetProperty("createdAt").ValueKind.Should().Be(JsonValueKind.Null);
        foot.TryGetProperty("sunatCode", out _).Should().BeFalse("el código tributario va por país (G-730)");
        var taxCode = units.Single(u => CodeOf(u) == "TONNE").GetProperty("taxCodes").EnumerateArray().Should().ContainSingle().Subject;
        taxCode.GetProperty("countryCode").GetString().Should().Be("PE");
        taxCode.GetProperty("code").GetString().Should().Be("TNE");
        units.Single(u => CodeOf(u) == "TONNE").GetProperty("conversion").GetProperty("factor").GetString().Should().Be("1000");
        units.Single(u => CodeOf(u) == "TRIP").GetProperty("conversion").ValueKind.Should().Be(JsonValueKind.Null);
    }

    [Fact]
    public async Task Una_lista_sin_cambios_responde_304_y_un_filtro_ilegible_400()
    {
        RequireApi();
        using var first = await SendAsync(new Call(HttpMethod.Get, UnitsUrl));

        using var again = await SendAsync(new Call(HttpMethod.Get, UnitsUrl) { IfNoneMatch = Quote(VersionOf(first)) });
        using var bad = await SendAsync(new Call(HttpMethod.Get, UnitsUrl + "?includeInactive=si"));

        again.StatusCode.Should().Be(HttpStatusCode.NotModified);
        bad.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await JsonOf(bad)).GetProperty("errors").TryGetProperty("includeInactive", out _).Should().BeTrue();
    }

    [Fact]
    public async Task CO_01_busca_sin_tildes()
    {
        RequireApi();

        var found = await ItemsOfAsync(CountriesUrl + "?search=peru&status=Active");

        var peru = found.Should().ContainSingle().Subject;
        peru.GetProperty("alpha2").GetString().Should().Be("PE");
        peru.GetProperty("officialName").GetString().Should().Be("Perú");
        peru.GetProperty("numeric").GetString().Should().Be("604");
    }

    [Fact]
    public async Task CO_03_es_solo_el_lugar_y_no_inventa_vigencia()
    {
        RequireApi();

        using var response = await SendAsync(new Call(HttpMethod.Get, CountriesUrl + "/BR"));
        using var again = await SendAsync(new Call(HttpMethod.Get, CountriesUrl + "/BR") { IfNoneMatch = Quote(1) });

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        VersionOf(response).Should().Be(1, "la versión de un país es la de su lugar (D-117)");
        var country = await JsonOf(response);
        country.TryGetProperty("validFrom", out _).Should().BeFalse();
        country.TryGetProperty("region", out _).Should().BeFalse("la configuración regional no es de Geografía (D-070)");
        country.GetProperty("territorialSchema").GetProperty("declared").GetBoolean().Should().BeFalse();
        country.GetProperty("codes").GetArrayLength().Should().Be(3);
        again.StatusCode.Should().Be(HttpStatusCode.NotModified);
    }

    [Fact]
    public async Task RS_01_y_RS_02_dan_lo_sugerido_por_pais()
    {
        RequireApi();

        var all = await ItemsOfAsync(SettingsUrl);
        using var response = await SendAsync(new Call(HttpMethod.Get, SettingsUrl + "/BR"));
        using var again = await SendAsync(new Call(HttpMethod.Get, SettingsUrl + "/BR") { IfNoneMatch = Quote(1) });

        all.Select(s => s.GetProperty("countryCode").GetString()).Should().BeInAscendingOrder().And.Contain(["CL", "PE"]);
        VersionOf(response).Should().Be(1);
        var brazil = await JsonOf(response);
        brazil.GetProperty("countryCode").GetString().Should().Be("BR");
        brazil.GetProperty("currencyCodes").EnumerateArray().Select(c => c.GetString()).Should().Equal("BRL", "USD");
        brazil.GetProperty("timeZones")[0].GetString().Should().Be("America/Sao_Paulo");
        brazil.GetProperty("weekStart").GetInt32().Should().Be(7);
        brazil.GetProperty("createdBy").GetString().Should().Be("carga-inicial");
        again.StatusCode.Should().Be(HttpStatusCode.NotModified);
    }

    [Theory]
    [InlineData("/ZZ")]
    [InlineData("/pe")]
    [InlineData("/PERU")]
    public async Task Un_pais_que_no_esta_es_404(string suffix)
    {
        RequireApi();

        foreach (var url in new[] { CountriesUrl, SettingsUrl })
        {
            using var response = await SendAsync(new Call(HttpMethod.Get, url + suffix));

            response.StatusCode.Should().Be(HttpStatusCode.NotFound, url);
            response.Content.Headers.ContentType!.MediaType.Should().Be(ProblemJson);
        }
    }

    [Fact]
    public async Task RS_03_declara_una_vez_cambia_con_la_version_y_deja_su_auditoria()
    {
        RequireApi();

        using var declared = await PutAsync("ES", Body, Declare);
        using var twice = await PutAsync("ES", Body, Declare);
        using var changed = await PutAsync("ES", Body with { CurrencyCodes = ["USD", "EUR"] }, Quote(1));
        using var stale = await PutAsync("ES", Body, Quote(1));

        declared.StatusCode.Should().Be(HttpStatusCode.Created, await declared.Content.ReadAsStringAsync(Ct));
        VersionOf(declared).Should().Be(1);
        (await JsonOf(declared)).GetProperty("countryCode").GetString().Should().Be("ES");
        declared.Headers.Location!.ToString().Should().EndWith(SettingsUrl + "/ES");
        twice.StatusCode.Should().Be(HttpStatusCode.PreconditionFailed);
        changed.StatusCode.Should().Be(HttpStatusCode.NoContent);
        VersionOf(changed).Should().Be(2);
        stale.StatusCode.Should().Be(HttpStatusCode.PreconditionFailed);

        using var read = await SendAsync(new Call(HttpMethod.Get, SettingsUrl + "/ES"));
        var region = await JsonOf(read);
        region.GetProperty("version").GetInt64().Should().Be(2);
        region.GetProperty("currencyCodes")[0].GetString().Should().Be("USD");
        region.GetProperty("updatedBy").GetString().Should().Be("usuario-de-prueba");

        using var scope = Fixture.Factory.Services.CreateScope();
        var trail = await scope.ServiceProvider.GetRequiredService<MdmDbContext>().AuditEntries.IgnoreQueryFilters()
            .Where(a => a.CountryCode == "ES").OrderBy(a => a.OccurredAt).ToListAsync(Ct);
        trail.Select(a => a.Action).Should().Equal("country_settings.declared", "country_settings.changed");
        trail.Should().OnlyContain(a => a.TenantId == TestJwtIssuer.InternalTenant);
    }

    [Fact]
    public async Task RS_03_sin_precondicion_es_428_y_con_las_dos_400()
    {
        RequireApi();

        using var none = await PutAsync("CL", Body);
        using var both = await PutAsync("CL", Body, Quote(1), Declare);

        none.StatusCode.Should().Be(HttpStatusCode.PreconditionRequired);
        both.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task RS_03_con_un_codigo_que_no_es_de_un_pais_es_404()
    {
        RequireApi();

        using var response = await PutAsync("ZZ", Body, Declare);

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task RS_03_dice_que_campo_esta_mal()
    {
        RequireApi();
        var cases = new (RegionBody Body, string Field, string Code)[]
        {
            (Body with { CurrencyCodes = ["XXX"] }, "currencyCodes", "validation.unknown_currency"),
            (Body with { CurrencyCodes = null }, "currencyCodes", "validation.currencies_required"),
            (Body with { TimeZones = ["America/Atlantida"] }, "timeZones", "validation.unknown_time_zone"),
            (Body with { FormatLocale = "es_CL" }, "formatLocale", "validation.unknown_locale"),
            (Body with { WeekStart = null }, "weekStart", "validation.week_start_invalid"),
        };

        foreach (var (body, field, code) in cases)
        {
            using var response = await PutAsync("CL", body, Quote(1));
            response.StatusCode.Should().Be(HttpStatusCode.BadRequest, field);
            (await JsonOf(response)).GetProperty("errors").GetProperty(field)[0].GetString().Should().Be(code);
        }
    }

    [Fact]
    public async Task Un_tenant_cliente_lee_pero_no_cambia_la_region_aunque_tenga_el_scope()
    {
        RequireApi();

        using var read = await SendAsync(new Call(HttpMethod.Get, SettingsUrl + "/CL"));
        using var write = await SendAsync(new Call(HttpMethod.Put, SettingsUrl + "/CL") { Body = Body, IfMatch = Quote(1) });

        read.StatusCode.Should().Be(HttpStatusCode.OK);
        write.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    private static string CodeOf(JsonElement item) => item.GetProperty("code").GetString()!;

    private async Task<IReadOnlyList<JsonElement>> ItemsOfAsync(string url)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, url));
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return [.. (await JsonOf(response)).GetProperty("items").EnumerateArray()];
    }

    private Task<HttpResponseMessage> PutAsync(string country, RegionBody body, params string[] preconditions) =>
        SendAsync(new Call(HttpMethod.Put, $"{SettingsUrl}/{country}")
        {
            Body = body,
            IfMatch = preconditions.FirstOrDefault(p => p != Declare),
            IfNoneMatch = preconditions.FirstOrDefault(p => p == Declare),
            Token = Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.InternalTenant.ToString() }),
        });

    private sealed record RegionBody(
        IReadOnlyList<string>? CurrencyCodes, IReadOnlyList<string>? TimeZones, string FormatLocale, string MeasurementSystem, int? WeekStart, string ClockCycle);
}

using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>D-117 por HTTP real y contra SQL Server: puertos a mano (TL-02, TL-04) y lugares que se desactivan y reactivan (PL-09, PL-10).</summary>
[Collection(MdmApiCollection.Name)]
public sealed class ManualPlacesE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Trade = "/api/v1/geo/trade-locations";
    private const string Places = "/api/v1/geo/places";

    private string Internal => Fixture.Issue(new TokenSpec { Subject = "ana", TenantClaim = TestJwtIssuer.InternalTenant.ToString() });

    private async Task<JsonElement> GetAsync(string url)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, url));
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return await JsonOf(response);
    }

    private async Task<Guid> PlaceAsync(string code) => (await GetAsync($"{Places}/resolve?value={code}&scheme=UBIGEO-INEI")).GetProperty("place").GetProperty("id").GetGuid();

    private Task<HttpResponseMessage> PostAsync(string url, object? body, long? version = null) =>
        SendAsync(new Call(HttpMethod.Post, url) { Token = Internal, Body = body, IfMatch = version is { } v ? Quote(v) : null });

    private async Task<long> ChangeAsync(string url, long version, object? body = null)
    {
        using var response = await PostAsync(url, body, version);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
        return VersionOf(response);
    }

    private static Dictionary<string, object?> Port(string code, Guid parent) => new()
    {
        ["unLocode"] = code, ["officialName"] = "Paita", ["nameWithoutDiacritics"] = "Paita", ["parentId"] = parent, ["functions"] = new[] { "SEAPORT" }, ["uneceStatus"] = "AI",
        ["uneceStatusDate"] = "2025-01-01", ["iataCode"] = null, ["sourceCode"] = "UNECE", ["sourceVersion"] = "UN/LOCODE 2025-1", ["reason"] = "Aún no publicado",
        ["geoReference"] = new { latitude = -5.08, longitude = -81.11, precision = "Locality", sourceCode = "UNECE" },
    };

    [Fact]
    public async Task Un_puerto_se_registra_se_corrige_se_desactiva_y_se_reactiva()
    {
        RequireApi();
        var region = await PlaceAsync("20");
        using var created = await PostAsync(Trade, Port("PEPAI", region));
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync(Ct));
        var url = created.Headers.Location!.ToString();
        var id = (await JsonOf(created)).GetProperty("id").GetGuid();
        var port = await GetAsync(url);
        port.GetProperty("parentId").GetGuid().Should().Be(region);
        port.GetProperty("tradeLocation").GetProperty("origin").GetString().Should().Be("Manual");
        port.GetProperty("tradeLocation").GetProperty("usableInTradeDocuments").GetBoolean().Should().BeTrue();

        using var repeated = await PostAsync(Trade, Port("PEPAI", region));
        await ShouldBeProblemAsync(repeated, HttpStatusCode.Conflict, "geo.code.duplicate");

        var attributes = new { functions = new[] { "SEAPORT", "ROAD" }, uneceStatus = "RQ", iataCode = (string?)null, reason = "UNECE lo revisa" };
        using var blind = await SendAsync(new Call(HttpMethod.Put, url + "/trade-attributes") { Token = Internal, Body = attributes });
        await ShouldBeProblemAsync(blind, HttpStatusCode.PreconditionRequired, "precondition.required");
        using var changed = await SendAsync(new Call(HttpMethod.Put, url + "/trade-attributes") { Token = Internal, Body = attributes, IfMatch = Quote(1) });
        changed.StatusCode.Should().Be(HttpStatusCode.NoContent, await changed.Content.ReadAsStringAsync(Ct));
        using var stale = await SendAsync(new Call(HttpMethod.Put, url + "/trade-attributes") { Token = Internal, Body = attributes, IfMatch = Quote(1) });
        stale.StatusCode.Should().Be(HttpStatusCode.PreconditionFailed);
        var trade = (await GetAsync(url)).GetProperty("tradeLocation");
        trade.GetProperty("uneceStatusDate").GetString().Should().Be("2025-01-01", "no darla la conserva");
        trade.GetProperty("usableInTradeDocuments").GetBoolean().Should().BeFalse();

        await ChangeAsync($"{Places}/{id}/deactivate", 2, new { reason = "Cerrado" });
        (await GetAsync(url)).GetProperty("status").GetString().Should().Be("Inactive");
        using var twice = await PostAsync($"{Places}/{id}/deactivate", null, 3);
        await ShouldBeProblemAsync(twice, HttpStatusCode.Conflict, "geo.place.already_inactive");
        (await ChangeAsync($"{Places}/{id}/reactivate", 3)).Should().Be(4);
        using var active = await PostAsync($"{Places}/{id}/reactivate", null, 4);
        await ShouldBeProblemAsync(active, HttpStatusCode.Conflict, "geo.place.already_active");
    }

    [Fact]
    public async Task Un_puerto_mal_escrito_dice_que_campo_o_que_regla_falla()
    {
        RequireApi();
        var region = await PlaceAsync("20");
        (string Field, object? Value, HttpStatusCode Status, string Code)[] cases =
        [
            ("reason", null, HttpStatusCode.BadRequest, "validation.failed"),
            ("functions", Array.Empty<string>(), HttpStatusCode.BadRequest, "validation.failed"),
            ("unLocode", "PEPA1", HttpStatusCode.UnprocessableEntity, "geo.code.invalid_format"),
            ("unLocode", "CLPAI", HttpStatusCode.UnprocessableEntity, "geo.code.country_mismatch"),
            ("functions", new[] { "BORDER_CROSSING" }, HttpStatusCode.UnprocessableEntity, "geo.trade_location.function_deprecated"),
            ("parentId", Guid.NewGuid(), HttpStatusCode.UnprocessableEntity, "geo.place.parent_not_found"),
            ("sourceCode", "OTRA", HttpStatusCode.UnprocessableEntity, "geo.source.unknown"),
        ];
        foreach (var (field, value, status, code) in cases)
        {
            var body = Port("PEZZZ", region);
            body[field] = value;
            using var response = await PostAsync(Trade, body);
            await ShouldBeProblemAsync(response, status, code);
        }

        using var notPort = await SendAsync(new Call(HttpMethod.Put, $"{Trade}/{region}/trade-attributes")
        {
            Token = Internal, IfMatch = Quote((await GetAsync($"{Places}/{region}")).GetProperty("version").GetInt64()), Body = new { functions = new[] { "ROAD" }, uneceStatus = "AI", reason = "x" },
        });
        await ShouldBeProblemAsync(notPort, HttpStatusCode.UnprocessableEntity, "geo.trade_location.not_trade_location");
    }

    [Fact]
    public async Task Desactivar_un_distrito_conserva_las_ubicaciones_que_lo_usan_y_deja_de_ofrecerlo()
    {
        RequireApi();
        var district = await PlaceAsync("250401");
        object Location(string code, string name) => new { code, name, locationTypeCode = "WAREHOUSE", countryCode = "PE", geoPlaceId = district, address = new { line1 = "Av. 1" } };
        var code = NewCode("L");
        using var created = await SendAsync(new Call(HttpMethod.Post, "/api/v1/locations") { Body = Location(code, "Almacén") });
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync(Ct));
        var url = created.Headers.Location!.ToString();

        using var province = await PostAsync($"{Places}/{await PlaceAsync("2504")}/deactivate", null, 1);
        await ShouldBeProblemAsync(province, HttpStatusCode.Conflict, "geo.place.has_children");
        await ChangeAsync($"{Places}/{district}/deactivate", 1);

        using var kept = await SendAsync(new Call(HttpMethod.Put, url) { IfMatch = Quote(VersionOf(created)), Body = Location(code, "Almacén corregido") });
        kept.IsSuccessStatusCode.Should().BeTrue(await kept.Content.ReadAsStringAsync(Ct));
        (await GetAsync(url)).GetProperty("geoPlaceId").GetGuid().Should().Be(district);
        using var another = await SendAsync(new Call(HttpMethod.Post, "/api/v1/locations") { Body = Location(NewCode("L"), "Otro") });
        another.IsSuccessStatusCode.Should().BeFalse("un lugar desactivado no se elige");
        await ChangeAsync($"{Places}/{district}/reactivate", 2);
    }

    [Fact]
    public async Task Un_pais_se_desactiva_con_la_version_de_su_ficha()
    {
        RequireApi();
        const string Country = "/api/v1/geo/countries/CN";
        using var read = await SendAsync(new Call(HttpMethod.Get, Country));
        var place = $"{Places}/{(await JsonOf(read)).GetProperty("placeId").GetGuid()}";

        var version = await ChangeAsync(place + "/deactivate", VersionOf(read));

        using var after = await SendAsync(new Call(HttpMethod.Get, Country));
        (await JsonOf(after)).GetProperty("status").GetString().Should().Be("Inactive");
        VersionOf(after).Should().Be(version);
        await ChangeAsync(place + "/reactivate", version);
    }
}

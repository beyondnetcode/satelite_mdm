using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Lugares y zonas de llenado (C-26 y F-01 a F-15 de API-MDM-002, D-118) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class FillingSiteE2ETest(MdmApiFixture fixture) : PartyLinksTestBase(fixture)
{
    private const string Search = "/api/v1/filling-sites";

    /// <summary>El cuerpo de un cambio: el código no se cambia ni se envía.</summary>
    private static JsonObject Changes(Action<JsonObject>? change = null)
    {
        var body = Body("P1", change);
        body.Remove("code");
        return body;
    }

    private static JsonObject Body(string code, Action<JsonObject>? change = null)
    {
        var body = new JsonObject { ["code"] = code, ["kindCode"] = "PACKING_PLANT", ["name"] = "Planta " + code, ["maxSimultaneousContainers"] = 4 };
        change?.Invoke(body);
        return body;
    }

    /// <summary>Un socio con una sede; la ruta de sus lugares, sin la del socio.</summary>
    private async Task<(Partner Partner, string Sites)> SeedAsync(string suffix = "P")
    {
        var partner = await CreatePartnerAsync(Unique + suffix);
        var establishment = await AddSiteAsync(partner, "S1");
        return (partner, $"/establishments/{establishment}/filling-sites");
    }

    private async Task<string> AddAsync(Partner partner, string path, object body)
    {
        using var response = await WriteAsync(partner, new Step(HttpMethod.Post, path, body));
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var created = await JsonOf(response);
        var route = $"{path}/{created.GetProperty("id").GetGuid()}";
        response.Headers.Location!.ToString().Should().Be(partner.Url + route);
        return route;
    }

    private static Call With(Partner partner, Step step) => new(step.Method, partner.Url + step.Suffix) { Body = step.Body, IfMatch = Quote(partner.Version) };

    private async Task<Guid> LocationAsync(string suffix)
    {
        var place = (await ReadAsync("/api/v1/geo/places/resolve?value=070101&scheme=UBIGEO-INEI")).GetProperty("place").GetProperty("id").GetGuid();
        var created = await CreatedAsync(new Call(HttpMethod.Post, "/api/v1/locations")
        {
            Body = new { code = Unique + suffix, name = "Almacén " + suffix, locationTypeCode = "WAREHOUSE", countryCode = "PE", geoPlaceId = place, address = new { line1 = "Av. Argentina 100" } },
        });
        return created.GetProperty("id").GetGuid();
    }

    [Fact]
    public async Task El_catalogo_trae_los_cuatro_tipos()
    {
        RequireApi();

        Items(await ReadAsync("/api/v1/catalogs/filling-site-kinds")).Select(k => Text(k, "code")).Should().Equal("FIELD", "OTHER", "PACKING_PLANT", "WAREHOUSE");
    }

    [Fact]
    public async Task Un_lugar_y_su_zona_recorren_su_ciclo_con_la_version_del_socio()
    {
        RequireApi();
        var (partner, sites) = await SeedAsync();
        var site = await AddAsync(partner, sites, Body("p 1", b => b["location"] = new JsonObject { ["latitude"] = -12.05m, ["longitude"] = -77.1m, ["geofenceRadiusMeters"] = 200 }));
        var zone = await AddAsync(partner, site + "/zones", new { code = "a", name = "Andén A", maxSimultaneousContainers = 2 });

        var read = await ReadAsync(partner.Url + site);
        (Text(read, "code"), Text(read, "status"), read.GetProperty("isCurrent").GetBoolean(), Text(read, "validFrom")).Should().Be(("P_1", "Active", true, Day()));
        read.GetProperty("location").GetProperty("geofenceRadiusMeters").GetInt32().Should().Be(200);
        read.GetProperty("acceptedDangerousGoodsCodes").GetArrayLength().Should().Be(0);
        Text(await ReadAsync(partner.Url + zone), "code").Should().Be("A");

        await ActAsync(partner, new Step(HttpMethod.Put, zone, new { name = "Andén B" }));
        await ActAsync(partner, new Step(HttpMethod.Post, zone + "/deactivate"));
        await ActAsync(partner, new Step(HttpMethod.Post, zone + "/reactivate"));
        await ActAsync(partner, new Step(HttpMethod.Put, site, Changes(b => b["name"] = "Otra")));
        await ActAsync(partner, new Step(HttpMethod.Post, site + "/deactivate", new { reason = "obras" }));
        await ActAsync(partner, new Step(HttpMethod.Post, site + "/reactivate"));
        await ActAsync(partner, new Step(HttpMethod.Delete, site, new { reason = "fin de contrato" }));

        var closed = await ReadAsync(partner.Url + site);
        (Text(closed, "code"), Text(closed, "name"), Text(closed, "status"), closed.GetProperty("location").ValueKind).Should().Be(("P_1", "Otra", "Closed", JsonValueKind.Null));
        Text(closed.GetProperty("zones")[0], "status").Should().Be("Inactive");
        Items(await ReadAsync(partner.Url + sites + "?status=active")).Should().BeEmpty();
        Items(await ReadAsync(partner.Url + sites)).Should().ContainSingle();
        (await ReadAsync(partner.Url)).GetProperty("establishments")[0].GetProperty("fillingSites").GetArrayLength().Should().Be(1);
        await RejectedAsync(With(partner, new Step(HttpMethod.Post, site + "/reactivate")), HttpStatusCode.Conflict, "filling_site.closed");
        await RejectedAsync(With(partner, new Step(HttpMethod.Post, sites, Body("P_1"))), HttpStatusCode.Conflict, "filling_site.code_not_unique");

        (await AuditTrailOfAsync(partner)).Select(a => a.Action).Where(a => a.StartsWith("filling_", StringComparison.Ordinal)).Should().Equal(
            "filling_site.opened", "filling_zone.added", "filling_zone.changed", "filling_zone.deactivated", "filling_zone.reactivated",
            "filling_site.changed", "filling_site.deactivated", "filling_site.reactivated", "filling_site.closed");
    }

    /// <summary>G-753: el sitio declara la ubicación donde está, y el maestro de ubicaciones dice quién la usa.</summary>
    [Fact]
    public async Task La_ubicacion_se_conserva_si_no_se_nombra_y_se_quita_con_nulo()
    {
        RequireApi();
        var (partner, sites) = await SeedAsync();
        var location = await LocationAsync("L");
        var site = await AddAsync(partner, sites, Body("P1", b => b["locationId"] = location.ToString()));

        var use = Items(await ReadAsync($"/api/v1/locations/{location}/uses")).Single();
        (Text(use, "kind"), Text(use, "code"), Text(use, "partyCode")).Should().Be(("FILLING_SITE", "P1", partner.Code));
        await WrittenAsync(new Call(HttpMethod.Post, $"/api/v1/locations/{location}/deactivate") { IfMatch = Quote(1) });

        await ActAsync(partner, new Step(HttpMethod.Put, site, Changes()));
        (await ReadAsync(partner.Url + site)).GetProperty("locationId").GetGuid().Should().Be(location);
        await ActAsync(partner, new Step(HttpMethod.Put, site, Changes(b => b["locationId"] = null)));
        (await ReadAsync(partner.Url + site)).GetProperty("locationId").ValueKind.Should().Be(JsonValueKind.Null);

        var again = new Step(HttpMethod.Put, site, Changes(b => b["locationId"] = location.ToString()));
        await RejectedAsync(With(partner, again), HttpStatusCode.UnprocessableEntity, "filling_site.location_not_usable");
        var unknown = new Step(HttpMethod.Put, site, Changes(b => b["locationId"] = Guid.NewGuid().ToString()));
        await RejectedAsync(With(partner, unknown), HttpStatusCode.UnprocessableEntity, "filling_site.location_not_found");
    }

    [Fact]
    public async Task Cada_error_responde_lo_que_dice_el_contrato()
    {
        RequireApi();
        var (partner, sites) = await SeedAsync();
        var site = await AddAsync(partner, sites, Body("P1"));
        Call Open(Action<JsonObject> change) => With(partner, new Step(HttpMethod.Post, sites, Body("P2", change)));

        await InvalidAsync(Open(b => b["location"] = new JsonObject { ["latitude"] = 1 }), "location", "validation.location_incomplete");
        await InvalidAsync(Open(b => b["maxSimultaneousContainers"] = 100), "maxSimultaneousContainers", "validation.capacity_out_of_range");
        await InvalidAsync(Open(b => b["acceptedDangerousGoodsCodes"] = new JsonArray(" ")), "acceptedDangerousGoodsCodes", "validation.accepted_dangerous_goods_codes_invalid");
        await RejectedAsync(Open(b => b["kindCode"] = "NONE"), HttpStatusCode.UnprocessableEntity, "filling_site.kind_not_supported");
        await RejectedAsync(Open(b => b["acceptedDangerousGoodsCodes"] = new JsonArray("3")), HttpStatusCode.UnprocessableEntity, "filling_site.dangerous_goods_not_accepted");
        await RejectedAsync(
            Open(b => (b["acceptsDangerousGoods"], b["acceptedDangerousGoodsCodes"]) = (true, new JsonArray("3"))), HttpStatusCode.UnprocessableEntity, "filling_site.dangerous_goods_unknown");
        await RejectedAsync(With(partner, new Step(HttpMethod.Post, site + "/zones", new { code = "Z", name = "Z", maxSimultaneousContainers = 5 })), HttpStatusCode.UnprocessableEntity, "filling_zone.capacity_exceeds_site");
        await RejectedAsync(With(partner, new Step(HttpMethod.Post, site + "/reactivate")), HttpStatusCode.Conflict, "filling_site.already_active");
        await RejectedAsync(With(partner, new Step(HttpMethod.Put, site, Changes())) with { IfMatch = null }, HttpStatusCode.PreconditionRequired, "precondition.required");
        await RejectedAsync(With(partner, new Step(HttpMethod.Put, site, Changes())) with { IfMatch = Quote(1) }, HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(With(partner, new Step(HttpMethod.Put, $"{sites}/{Guid.NewGuid()}", Changes())), HttpStatusCode.NotFound, "common.not_found");
        await InvalidAsync(new Call(HttpMethod.Get, partner.Url + sites + "?status=Active"), "status", "validation.status_invalid");

        await ActAsync(partner, new Step(HttpMethod.Post, "/suspend"));
        await RejectedAsync(Open(_ => { }), HttpStatusCode.Conflict, "party.not_active");
        await ActAsync(partner, new Step(HttpMethod.Put, site, Changes(b => b["name"] = "Corregida")));
        await ActAsync(partner, new Step(HttpMethod.Post, "/activate"));
        await ActAsync(partner, new Step(HttpMethod.Delete, sites.Replace("/filling-sites", string.Empty, StringComparison.Ordinal)));
        Text(await ReadAsync(partner.Url + site), "status").Should().Be("Closed");
        await RejectedAsync(Open(_ => { }), HttpStatusCode.Conflict, "filling_site.establishment_closed");
    }

    [Fact]
    public async Task Las_consultas_cruzan_socios_y_no_tenants()
    {
        RequireApi();
        var (first, firstSites) = await SeedAsync("A");
        var (second, secondSites) = await SeedAsync("B");
        var location = await LocationAsync("G");
        var placed = await CreatePartnerAsync(Unique + "C");
        var office = await AddAsync(placed, "/establishments", new { code = "S1", kindCode = "BRANCH", name = "Sede", locationId = location });
        string IdOf(string route) => route[(route.LastIndexOf('/') + 1)..];
        var a = IdOf(await AddAsync(first, firstSites, Body(Unique + "1")));
        var b = IdOf(await AddAsync(second, secondSites, Body(Unique + "2")));
        var c = IdOf(await AddAsync(placed, office + "/filling-sites", Body(Unique + "3")));

        var page = await ReadAsync($"{Search}?code={Unique}&limit=2");
        Items(page).Select(s => Text(s, "id")).Should().Equal(a, b);
        Items(await ReadAsync($"{Search}?code={Unique}&limit=2&cursor={Text(page, "nextCursor")}")).Select(s => Text(s, "id")).Should().Equal(c);
        Items(await ReadAsync($"{Search}?partyId={second.Id}&status=active")).Select(s => Text(s, "partyId")).Should().Equal(second.Id.ToString());
        Items(await ReadAsync($"{Search}/batch?ids={b},{a},{Guid.NewGuid()}")).Select(s => Text(s, "id")).Should().Equal(a, b);

        // Por el distrito y por el departamento que lo contiene: la dirección de la sede es la de su ubicación.
        foreach (var code in new[] { "070101", "07" })
        {
            var place = (await ReadAsync("/api/v1/geo/places/resolve?scheme=UBIGEO-INEI&value=" + code)).GetProperty("place").GetProperty("id").GetString();
            Items(await ReadAsync($"{Search}/by-place/{place}?limit=200")).Select(s => Text(s, "id")).Should().Contain(c).And.NotContain(a);
        }

        Items(await ReadAsync($"{Search}?code={Unique}", TokenOfB)).Should().BeEmpty();
        Items(await ReadAsync($"{Search}/batch?ids={a}", TokenOfB)).Should().BeEmpty();
        await RejectedAsync(new Call(HttpMethod.Get, first.Url + firstSites) { Token = TokenOfB }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Get, $"{Search}/by-place/{Guid.NewGuid()}"), HttpStatusCode.NotFound, "common.not_found");
        await InvalidAsync(new Call(HttpMethod.Get, Search + "/batch?ids=x"), "ids", "validation.ids_invalid");
        await InvalidAsync(new Call(HttpMethod.Get, Search + "/batch"), "ids", "validation.ids_required");
    }
}

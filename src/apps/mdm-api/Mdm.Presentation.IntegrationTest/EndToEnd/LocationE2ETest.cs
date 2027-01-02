using System.Globalization;
using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Ubicaciones (API-MDM-007, ADR-MDM-003) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class LocationE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Locations = "/api/v1/locations";
    private const string Parties = "/api/v1/parties";
    private const string Systems = "/api/v1/catalogs/external-systems";

    private string TokenOfB => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.TenantB.ToString(), Subject = "adversario-b" });

    private async Task<JsonElement> GetAsync(string url)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, url));
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return await JsonOf(response);
    }

    private async Task<Guid> PlaceAsync(string code) => (await GetAsync("/api/v1/geo/places/resolve?value=" + code)).GetProperty("place").GetProperty("id").GetGuid();

    private async Task<Guid> CreateAsync(string url, object body, long? version = null)
    {
        using var response = await SendAsync(new Call(HttpMethod.Post, url) { Body = body, IfMatch = version is { } v ? Quote(v) : null });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var id = (await JsonOf(response)).GetProperty("id").GetGuid();
        response.Headers.Location!.ToString().Should().Be($"{url}/{id}");
        return id;
    }

    private async Task WriteAsync(HttpMethod method, string url, (long Version, object? Body) write)
    {
        using var response = await SendAsync(new Call(method, url) { Body = write.Body, IfMatch = Quote(write.Version) });
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
        VersionOf(response).Should().Be(write.Version + 1);
    }

    private async Task RejectedAsync(Call call, HttpStatusCode status, string code)
    {
        using var response = await SendAsync(call);
        await ShouldBeProblemAsync(response, status, code);
    }

    private async Task<Guid> ExternalSystemAsync(string code)
    {
        using var response = await SendAsync(new Call(HttpMethod.Post, Systems)
        {
            Body = new { code, name = "ERP " + Unique, origin = "GROUP", objectTypes = new[] { new { code = "PLANT", name = "Centro" } } },
        });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await JsonOf(response)).GetProperty("id").GetGuid();
    }

#pragma warning disable S107 // Su código, su lugar, su calle y, si no es el de todas, su punto.
    private object Warehouse(string suffix, Guid place, string line1 = "Av. Argentina 100", decimal latitude = -12.0561234m) => new
#pragma warning restore S107
    {
        code = Unique + suffix,
        name = $"Almacén {Unique} {suffix}",
        locationTypeCode = "WAREHOUSE",
        countryCode = "PE",
        geoPlaceId = place,
        address = new { line1, reference = "Puerta 3" },
        point = new { latitude, longitude = -77.1345678m, precision = "Exact", source = "Manual" },
    };

    /// <summary>Un socio con una partida registral, que no lleva dígito verificador.</summary>
    private Task<Guid> PartnerAsync(string suffix) => CreateAsync(Parties, new
    {
        type = "ORGANIZATION",
        code = Unique + suffix,
        legalName = $"Compañía {Unique} {suffix}",
        primaryIdentifier = new
        {
            countryCode = "PE",
            schemeCode = "PE-PARTIDA",
            value = Random.Shared.Next(10_000_000, 99_999_999).ToString(CultureInfo.InvariantCulture),
            validFrom = "2020-01-01",
        },
    });

    private static object Site(Guid location, string name = "Almacén") => new { code = "S1", kindCode = "BRANCH", name, locationId = location };

    [Fact]
    public async Task Un_almacen_usado_por_dos_entidades_se_registra_una_vez_y_corregirlo_llega_a_las_dos()
    {
        RequireApi();
        var callao = await PlaceAsync("070101");
        var warehouse = await CreateAsync(Locations, Warehouse("W", callao));
        var (first, second) = (await PartnerAsync("P1"), await PartnerAsync("P2"));
        await CreateAsync($"{Parties}/{first}/establishments", Site(warehouse), 1);
        var site = await CreateAsync($"{Parties}/{second}/establishments", Site(warehouse), 1);

        var uses = (await GetAsync($"{Locations}/{warehouse}/uses")).GetProperty("items").EnumerateArray().ToList();
        uses.Select(u => u.GetProperty("partyCode").GetString()).Should().Equal(Unique + "P1", Unique + "P2");
        uses.Select(u => u.GetProperty("kind").GetString()).Should().OnlyContain(k => k == "ESTABLISHMENT");

        await WriteAsync(HttpMethod.Put, $"{Locations}/{warehouse}", (1, Warehouse("W", callao, "Av. Argentina 200")));

        foreach (var party in new[] { first, second })
        {
            // Con el ETag anterior: la versión del socio no cambió, pero su dirección sí.
            using var read = await SendAsync(new Call(HttpMethod.Get, $"{Parties}/{party}") { IfNoneMatch = Quote(2) });
            read.StatusCode.Should().Be(HttpStatusCode.OK);
            var establishment = (await JsonOf(read)).GetProperty("establishments")[0];
            establishment.GetProperty("locationId").GetGuid().Should().Be(warehouse);
            establishment.GetProperty("location").GetProperty("code").GetString().Should().Be(Unique + "W");
            establishment.GetProperty("address").GetProperty("line1").GetString().Should().Be("Av. Argentina 200");
            establishment.GetProperty("address").GetProperty("geoPlaceId").GetGuid().Should().Be(callao);
        }

        // Desactivada, no admite usos nuevos y conserva los que tiene.
        await WriteAsync(HttpMethod.Post, $"{Locations}/{warehouse}/deactivate", (2, new { reason = "obras" }));
        var third = await PartnerAsync("P3");
        await RejectedAsync(
            new Call(HttpMethod.Post, $"{Parties}/{third}/establishments") { Body = Site(warehouse), IfMatch = Quote(1) },
            HttpStatusCode.UnprocessableEntity, "establishment.location_not_usable");
        await WriteAsync(HttpMethod.Put, $"{Parties}/{second}/establishments/{site}", (2, Site(warehouse, "Almacén central")));
    }

    [Fact]
    public async Task Una_ubicacion_vuelve_como_se_guardo_con_su_direccion_escrita_como_en_su_pais()
    {
        RequireApi();
        var yard = await CreateAsync(Locations, new { code = Unique + "Y", name = "Patio " + Unique, locationTypeCode = "CONTAINER_YARD", countryCode = "PE", point = new { latitude = -11.9m, longitude = -77.1m, precision = "Area", source = "Imported" } });
        var place = await PlaceAsync("070101");
        var body = JsonSerializer.SerializeToNode(Warehouse("W", place))!;
        body["parentLocationId"] = yard;
        var id = await CreateAsync(Locations, body);

        var read = await GetAsync($"{Locations}/{id}");

        read.GetProperty("status").GetString().Should().Be("Active");
        read.GetProperty("isUsable").GetBoolean().Should().BeTrue();
        read.GetProperty("geoPlace").GetProperty("canonicalCode").GetProperty("value").GetString().Should().Be("070101");
        read.GetProperty("parent").GetProperty("code").GetString().Should().Be(Unique + "Y");
        read.GetProperty("point").GetProperty("latitude").GetDecimal().Should().Be(-12.0561234m);
        read.GetProperty("address").GetProperty("formattedLines")[0].GetString().Should().Be("Av. Argentina 100");
        (await GetAsync($"{Locations}/{yard}")).GetProperty("address").ValueKind.Should().Be(JsonValueKind.Null);

        var cycle = new { name = "Patio", locationTypeCode = "CONTAINER_YARD", countryCode = "PE", parentLocationId = id, geoPlaceId = place };
        await RejectedAsync(new Call(HttpMethod.Put, $"{Locations}/{yard}") { Body = cycle, IfMatch = Quote(1) }, HttpStatusCode.UnprocessableEntity, "location.parent_cycle");
        await RejectedAsync(new Call(HttpMethod.Put, $"{Locations}/{yard}") { Body = cycle }, HttpStatusCode.PreconditionRequired, "precondition.required");
    }

    [Fact]
    public async Task Una_ubicacion_desactivada_se_reactiva()
    {
        RequireApi();
        var id = await CreateAsync(Locations, Warehouse("W", await PlaceAsync("070101")));

        await WriteAsync(HttpMethod.Post, $"{Locations}/{id}/deactivate", (1, null));
        (await GetAsync($"{Locations}/{id}")).GetProperty("status").GetString().Should().Be("Inactive");
        await WriteAsync(HttpMethod.Post, $"{Locations}/{id}/activate", (2, null));

        (await GetAsync($"{Locations}/{id}")).GetProperty("status").GetString().Should().Be("Active");
    }

    [Fact]
    public async Task Los_identificadores_no_se_repiten_en_las_mismas_fechas_y_sirven_para_buscar()
    {
        RequireApi();
        var place = await PlaceAsync("070101");
        var (a, b) = (await CreateAsync(Locations, Warehouse("A", place)), await CreateAsync(Locations, Warehouse("B", place)));
        var system = "ERP_" + Unique.Replace('-', '_');
        var erp = await ExternalSystemAsync(system);
        object Plant(string? from = null, string? to = null) => new { scheme = "ERP", value = "PLT-" + Unique, externalSystemId = erp, validFrom = from, validTo = to };

        var first = await CreateAsync($"{Locations}/{a}/identifiers", Plant("2025-01-01"), 1);
        await RejectedAsync(new Call(HttpMethod.Post, $"{Locations}/{b}/identifiers") { Body = Plant(), IfMatch = Quote(1) }, HttpStatusCode.Conflict, "location.identifier.duplicate");
        await RejectedAsync(
            new Call(HttpMethod.Post, $"{Locations}/{b}/identifiers") { Body = new { scheme = "ERP", value = "X", externalSystemId = Guid.NewGuid() }, IfMatch = Quote(1) },
            HttpStatusCode.UnprocessableEntity, "external_reference.system_unknown");
        await RejectedAsync(
            new Call(HttpMethod.Post, $"{Locations}/{b}/identifiers") { Body = new { scheme = "GLN", value = "123" }, IfMatch = Quote(1) },
            HttpStatusCode.BadRequest, "validation.failed");
        (await GetAsync($"{Locations}?scheme=ERP&identifierValue=PLT-{Unique}")).GetProperty("items")[0].GetProperty("id").GetGuid().Should().Be(a);

        await WriteAsync(HttpMethod.Post, $"{Locations}/{a}/identifiers/{first}/end", (2, new { validTo = "2025-12-31" }));
        await CreateAsync($"{Locations}/{b}/identifiers", Plant("2026-01-01"), 1);

        // El sistema que se desactiva no admite códigos nuevos; los que ya tiene se siguen leyendo.
        await WriteAsync(HttpMethod.Post, $"{Systems}/{system}/deactivate", (1, null));
        await RejectedAsync(
            new Call(HttpMethod.Post, $"{Locations}/{b}/identifiers") { Body = new { scheme = "ERP", value = "Y", externalSystemId = erp }, IfMatch = Quote(2) },
            HttpStatusCode.UnprocessableEntity, "external_reference.system_inactive");

        (await GetAsync($"{Locations}?scheme=ERP&identifierValue=PLT-{Unique}&externalSystemId={erp}")).GetProperty("items").EnumerateArray()
            .Select(l => l.GetProperty("id").GetGuid()).Should().Equal(b);
        (await GetAsync($"{Locations}/{a}")).GetProperty("identifiers")[0].GetProperty("isCurrent").GetBoolean().Should().BeFalse();
    }

    [Fact]
    public async Task El_listado_filtra_y_pagina_por_codigo()
    {
        RequireApi();
        var (callao, bellavista) = (await PlaceAsync("070101"), await PlaceAsync("070102"));
        await CreateAsync(Locations, Warehouse("L1", callao, "Jr. " + Unique));
        await CreateAsync(Locations, Warehouse("L2", callao));
        await CreateAsync(Locations, Warehouse("L3", bellavista));

        var page = await GetAsync($"{Locations}?search=almacen%20{Unique}&limit=2");
        var rest = await GetAsync($"{Locations}?search=almacen%20{Unique}&limit=2&cursor={Uri.EscapeDataString(page.GetProperty("nextCursor").GetString()!)}");

        static IEnumerable<string?> Codes(JsonElement list) => list.GetProperty("items").EnumerateArray().Select(l => l.GetProperty("code").GetString());
        Codes(page).Should().Equal(Unique + "L1", Unique + "L2");
        Codes(rest).Should().Equal(Unique + "L3");
        rest.GetProperty("hasMore").GetBoolean().Should().BeFalse();
        Codes(await GetAsync($"{Locations}?search={Unique}&geoPlaceId={bellavista}&status=Active&locationTypeCode=WAREHOUSE&countryCode=PE")).Should().Equal(Unique + "L3");
        Codes(await GetAsync($"{Locations}?search=jr.%20{Unique}")).Should().Equal(Unique + "L1");
        await RejectedAsync(new Call(HttpMethod.Get, Locations), HttpStatusCode.UnprocessableEntity, "validation.filter_required");
        await RejectedAsync(new Call(HttpMethod.Get, $"{Locations}?search={Unique}&limit=201"), HttpStatusCode.UnprocessableEntity, "validation.limit_out_of_range");
        await RejectedAsync(new Call(HttpMethod.Get, Locations + "?geoPlaceId=x"), HttpStatusCode.BadRequest, "validation.failed");
    }

    [Fact]
    public async Task El_punto_propuesto_guarda_su_fuente_y_la_licencia_que_permite_conservarlo()
    {
        RequireApi();
        var place = await PlaceAsync("070101");
        const string Proposals = Locations + "/point-proposals";
        object Asking(string line1) => new { countryCode = "PE", geoPlaceId = place, address = new { line1 } };

        using var asked = await SendAsync(new Call(HttpMethod.Post, Proposals) { Body = Asking("Av. Argentina 100") });
        asked.StatusCode.Should().Be(HttpStatusCode.OK, await asked.Content.ReadAsStringAsync(Ct));
        var found = await JsonOf(asked);
        var source = found.GetProperty("license").GetProperty("sourceCode").GetString();
        var proposal = found.GetProperty("items")[0];

        object Point(string from, string? code) => new
        {
            latitude = proposal.GetProperty("latitude").GetDecimal(),
            longitude = proposal.GetProperty("longitude").GetDecimal(),
            precision = proposal.GetProperty("precision").GetString(),
            source = from,
            sourceCode = code,
        };
        object Body(string suffix, object point) => new { code = Unique + suffix, name = "Geo " + Unique, locationTypeCode = "WAREHOUSE", countryCode = "PE", geoPlaceId = place, point };

        var saved = (await GetAsync($"{Locations}/{await CreateAsync(Locations, Body("G", Point("Geocoded", source)))}")).GetProperty("point");
        saved.GetProperty("source").GetString().Should().Be("Geocoded");
        saved.GetProperty("sourceCode").GetString().Should().Be("AMAZON_LOCATION");
        saved.GetProperty("license").GetProperty("name").GetString().Should().Be("AWS Service Terms, §82");
        saved.GetProperty("license").GetProperty("attributionText").GetString().Should().Contain("Amazon Location Service");

        // La fuente de los ubigeos existe, pero nadie comprobó que se pueda conservar un punto suyo.
        await RejectedAsync(new Call(HttpMethod.Post, Locations) { Body = Body("H", Point("Geocoded", "INEI")) }, HttpStatusCode.UnprocessableEntity, "location.point_source_not_storable");
        await RejectedAsync(new Call(HttpMethod.Post, Locations) { Body = Body("I", Point("Geocoded", null)) }, HttpStatusCode.BadRequest, "validation.failed");
        await RejectedAsync(new Call(HttpMethod.Post, Proposals) { Body = Asking("caido") }, HttpStatusCode.ServiceUnavailable, "geocoding.unavailable");
        await RejectedAsync(new Call(HttpMethod.Post, Proposals), HttpStatusCode.BadRequest, "validation.failed");
    }

    [Fact]
    public async Task Al_cambiar_la_direccion_el_punto_geocodificado_para_la_anterior_no_queda()
    {
        RequireApi();
        var place = await PlaceAsync("070101");
        object Body(string line1, object? point, string? reference = null) => new
        {
            code = Unique + "O",
            name = "Obsoleto " + Unique,
            locationTypeCode = "WAREHOUSE",
            countryCode = "PE",
            geoPlaceId = place,
            address = new { line1, reference },
            point,
        };
        var proposed = new { latitude = -12.0561234m, longitude = -77.1345678m, precision = "Address", source = "Geocoded", sourceCode = "AMAZON_LOCATION" };
        var url = $"{Locations}/{await CreateAsync(Locations, Body("Av. Argentina 100", proposed))}";
        async Task<JsonElement> SavedAsync() => (await GetAsync(url)).GetProperty("point");
        static object AsRead(JsonElement point) => new
        {
            latitude = point.GetProperty("latitude").GetDecimal(),
            longitude = point.GetProperty("longitude").GetDecimal(),
            precision = "Address",
            source = "Geocoded",
            sourceCode = "AMAZON_LOCATION",
            capturedAt = point.GetProperty("capturedAt").GetString(),
        };

        // La referencia no sitúa el punto: el leído, devuelto tal cual, se conserva.
        await WriteAsync(HttpMethod.Put, url, (1, Body("Av. Argentina 100", AsRead(await SavedAsync()), "Puerta 3")));
        var saved = await SavedAsync();
        saved.GetProperty("source").GetString().Should().Be("Geocoded");

        await WriteAsync(HttpMethod.Put, url, (2, Body("Av. Argentina 200", AsRead(saved))));
        (await SavedAsync()).ValueKind.Should().Be(JsonValueKind.Null, "ese punto era de la dirección anterior");

        // Propuesto otra vez para la nueva dirección, aunque caiga en el mismo sitio, es un punto nuevo.
        await WriteAsync(HttpMethod.Put, url, (3, Body("Av. Argentina 200", proposed)));
        await WriteAsync(HttpMethod.Put, url, (4, Body("Av. Argentina 300", proposed)));
        (await SavedAsync()).GetProperty("source").GetString().Should().Be("Geocoded");
    }

    [Fact]
    public async Task Avisa_de_las_que_podrian_ser_el_mismo_sitio_y_dice_por_que()
    {
        RequireApi();
        var place = await PlaceAsync("070101");
        var line = "Calle " + Unique;
        // En un punto que no usa ninguna otra prueba.
        var id = await CreateAsync(Locations, Warehouse("D", place, line, -13.0561234m));

        async Task<List<JsonElement>> FindAsync(string query) =>
            [.. (await GetAsync($"{Locations}/duplicate-candidates?countryCode=PE&{query}")).GetProperty("items").EnumerateArray()];
        static IEnumerable<string?> Reasons(JsonElement candidate) => candidate.GetProperty("matchedBy").EnumerateArray().Select(m => m.GetString());

        var all = await FindAsync($"name=almacen%20{Unique}%20d&line1={Uri.EscapeDataString(line.ToLowerInvariant())}&geoPlaceId={place}&latitude=-13.0565&longitude=-77.1343");
        all.Should().ContainSingle();
        all[0].GetProperty("location").GetProperty("id").GetGuid().Should().Be(id);
        Reasons(all[0]).Should().Equal("NAME", "ADDRESS", "POINT");
        (await GetAsync($"{Locations}/duplicate-candidates?countryCode=PE&line1={Uri.EscapeDataString(line)}&geoPlaceId={place}")).GetProperty("hasMore").GetBoolean().Should().BeFalse();
        (await FindAsync($"line1={Uri.EscapeDataString(line)}")).Should().BeEmpty("la misma calle en otro lugar es otro sitio");
        (await FindAsync($"line1={Uri.EscapeDataString(line)}&geoPlaceId={place}&excludeId={id}")).Should().BeEmpty();
        await RejectedAsync(new Call(HttpMethod.Get, $"{Locations}/duplicate-candidates?countryCode=PE&latitude=norte"), HttpStatusCode.BadRequest, "validation.failed");
    }

    [Fact]
    public async Task Otro_tenant_no_la_ve_ni_la_puede_usar_y_puede_repetir_su_codigo()
    {
        RequireApi();
        var place = await PlaceAsync("070101");
        var id = await CreateAsync(Locations, Warehouse("T", place));

        await RejectedAsync(new Call(HttpMethod.Get, $"{Locations}/{id}") { Token = TokenOfB }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Get, $"{Locations}/{id}/uses") { Token = TokenOfB }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Post, $"{Locations}/{id}/deactivate") { Token = TokenOfB, IfMatch = Quote(1) }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Post, Locations) { Body = Warehouse("T", place) }, HttpStatusCode.Conflict, "location.code_not_unique");
        using var other = await SendAsync(new Call(HttpMethod.Post, Locations) { Body = Warehouse("T", place), Token = TokenOfB });
        other.StatusCode.Should().Be(HttpStatusCode.Created);
        var foreign = (await JsonOf(other)).GetProperty("id").GetGuid();
        var partner = await PartnerAsync("PT");
        await RejectedAsync(
            new Call(HttpMethod.Post, $"{Parties}/{partner}/establishments") { Body = Site(foreign), IfMatch = Quote(1) },
            HttpStatusCode.UnprocessableEntity, "establishment.location_not_found");
    }

    [Fact]
    public async Task Los_tipos_de_ubicacion_y_los_esquemas_de_codigo_se_leen_del_servidor()
    {
        RequireApi();

        (await GetAsync("/api/v1/catalogs/location-types")).GetProperty("items").EnumerateArray().Select(t => t.GetProperty("code").GetString())
            .Should().BeEquivalentTo("OFFICE", "WAREHOUSE", "PLANT", "CONTAINER_YARD", "FUEL_STATION", "SITE");
        var peru = (await GetAsync("/api/v1/geo/code-schemes?countryCode=PE")).GetProperty("items").EnumerateArray().ToList();
        var chile = (await GetAsync("/api/v1/geo/code-schemes?countryCode=CL&appliesTo=AdministrativeDivision")).GetProperty("items").EnumerateArray().ToList();

        var inei = peru.Single(s => s.GetProperty("code").GetString() == "UBIGEO-INEI");
        inei.GetProperty("authority").GetString().Should().StartWith("Instituto Nacional");
        inei.GetProperty("isCanonical").GetBoolean().Should().BeTrue();
        inei.GetProperty("codeCount").GetInt32().Should().BePositive();
        chile.Should().NotContain(s => s.GetProperty("countryCode").GetString() == "PE");
        (await GetAsync("/api/v1/geo/sources")).GetProperty("items").EnumerateArray().Select(s => s.GetProperty("code").GetString())
            .Should().Contain(["INEI", "ISO", "ORG", "UNECE"]);
        await RejectedAsync(new Call(HttpMethod.Get, "/api/v1/geo/code-schemes?appliesTo=Planet"), HttpStatusCode.BadRequest, "validation.failed");
    }
}

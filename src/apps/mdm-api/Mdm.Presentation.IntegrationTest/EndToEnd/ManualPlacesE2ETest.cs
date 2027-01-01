using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>D-117 por HTTP real y contra SQL Server: puertos (TL-02, TL-04), lugares (PL-03, PL-09, PL-10, PL-12, CD-02) y países (CO-02) a mano.</summary>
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

    private static Dictionary<string, object?> NewPlace(string type, Guid parent, string name) => new()
    {
        ["type"] = type, ["parentId"] = parent, ["officialName"] = name, ["sourceCode"] = "ORG", ["canonicalCode"] = null,
    };

    private static Dictionary<string, object?> District(string code, Guid parent)
    {
        var body = NewPlace("AdministrativeDivision", parent, "Alto Purús");
        body["canonicalCode"] = new { schemeCode = "UBIGEO-INEI", value = code };
        return body;
    }

    private async Task<(Guid Id, string Url)> CreateAsync(string url, object body)
    {
        using var created = await PostAsync(url, body);
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync(Ct));
        return ((await JsonOf(created)).GetProperty("id").GetGuid(), created.Headers.Location!.ToString());
    }

    [Fact]
    public async Task Un_distrito_nuevo_se_registra_y_sirve_para_proponer_una_creacion()
    {
        RequireApi();
        var (province, origin) = (await PlaceAsync("2502"), await PlaceAsync("250202"));
        var (id, url) = await CreateAsync(Places, District("250205", province));
        var district = await GetAsync(url);
        district.GetProperty("path").GetString().Should().Be("PE/25/2502/250205");
        district.GetProperty("levelLabel").GetString().Should().Be("Distrito");
        (await GetAsync($"{Places}?parentId={province}&pageSize=50")).GetProperty("items").EnumerateArray().Select(p => p.GetProperty("id").GetGuid()).Should().Contain(id);
        using var repeated = await PostAsync(Places, District("250205", province));
        await ShouldBeProblemAsync(repeated, HttpStatusCode.Conflict, "geo.code.duplicate");

        var (_, proposal) = await CreateAsync("/api/v1/geo/successions", new
        {
            type = "Creation", legalAct = "Ley 32001", effectiveOn = "2026-01-01",
            participants = new object[] { new { placeId = origin, role = "Predecessor", continues = true }, new { placeId = id, role = "Successor" } },
        });

        using var busy = await PostAsync($"{Places}/{id}/deactivate", null, 1);
        await ShouldBeProblemAsync(busy, HttpStatusCode.Conflict, "geo.succession.pending_review");
        using var rejected = await SendAsync(new Call(HttpMethod.Post, proposal + "/reject")
        {
            Token = Fixture.Issue(new TokenSpec { Subject = "bruno", TenantClaim = TestJwtIssuer.InternalTenant.ToString() }), IfMatch = Quote(1), Body = new { reason = "Prueba" },
        });
        rejected.StatusCode.Should().Be(HttpStatusCode.NoContent, await rejected.Content.ReadAsStringAsync(Ct));
        await ChangeAsync($"{Places}/{id}/deactivate", 1);
    }

    [Fact]
    public async Task Un_lugar_mal_escrito_dice_que_campo_o_que_regla_falla()
    {
        RequireApi();
        var province = await PlaceAsync("2502");
        var brazil = (await GetAsync("/api/v1/geo/countries/BR")).GetProperty("placeId").GetGuid();
        object Code(string scheme, string value) => new { schemeCode = scheme, value };
        (string Field, object? Value, HttpStatusCode Status, string Code)[] cases =
        [
            ("type", "TradeLocation", HttpStatusCode.BadRequest, "validation.failed"),
            ("canonicalCode", null, HttpStatusCode.BadRequest, "validation.failed"),
            ("languageCode", "español", HttpStatusCode.BadRequest, "validation.failed"),
            ("parentId", brazil, HttpStatusCode.Conflict, "geo.country.schema_not_declared"),
            ("parentId", await PlaceAsync("250201"), HttpStatusCode.UnprocessableEntity, "geo.place.parent_level_invalid"),
            ("canonicalCode", Code("UBIGEO-INEI", "2502A9"), HttpStatusCode.UnprocessableEntity, "geo.code.invalid_format"),
            ("canonicalCode", Code("UBIGEO-INEI", "250399"), HttpStatusCode.UnprocessableEntity, "geo.code.hierarchy_mismatch"),
            ("canonicalCode", Code("UBIGEO-INEI", "250201"), HttpStatusCode.Conflict, "geo.code.duplicate"),
            ("type", "Locality", HttpStatusCode.UnprocessableEntity, "geo.scheme.not_applicable"),
        ];
        foreach (var (field, value, status, code) in cases)
        {
            var body = District("250299", province);
            body[field] = value;
            using var response = await PostAsync(Places, body);
            await ShouldBeProblemAsync(response, status, code);
        }
    }

    [Fact]
    public async Task Un_pais_nuevo_admite_localidades_y_puertos_pero_no_divisiones()
    {
        RequireApi();
        const string Countries = "/api/v1/geo/countries";
        var uruguay = new { alpha2 = "UY", alpha3 = "URY", numeric = "858", officialName = "Uruguay", englishName = "Uruguay", sourceCode = "ISO" };
        var (id, url) = await CreateAsync(Countries, uruguay);
        url.Should().EndWith("/UY");
        var country = await GetAsync(url);
        country.GetProperty("placeId").GetGuid().Should().Be(id);
        country.GetProperty("codes").GetArrayLength().Should().Be(3);
        using var repeated = await PostAsync(Countries, uruguay);
        await ShouldBeProblemAsync(repeated, HttpStatusCode.Conflict, "geo.code.duplicate");
        using var invented = await PostAsync(Countries, new { alpha2 = "ZZ", alpha3 = "ZZZ", numeric = "999", officialName = "Nada", sourceCode = "ISO" });
        await ShouldBeProblemAsync(invented, HttpStatusCode.UnprocessableEntity, "geo.code.invalid_format");

        var (locality, page) = await CreateAsync(Places, NewPlace("Locality", id, "Punta del Este"));
        var read = await GetAsync(page + "?view=full");
        read.GetProperty("path").GetString().Should().Be("UY/PUNTA-DEL-ESTE");
        read.GetProperty("canonicalCode").ValueKind.Should().Be(JsonValueKind.Null);
        read.GetProperty("codes").GetArrayLength().Should().Be(0);
        using var same = await PostAsync(Places, NewPlace("Locality", id, "punta  del esté"));
        await ShouldBeProblemAsync(same, HttpStatusCode.Conflict, "geo.place.name_duplicate");
        using var nested = await PostAsync(Places, NewPlace("Locality", locality, "Barrio"));
        await ShouldBeProblemAsync(nested, HttpStatusCode.UnprocessableEntity, "geo.place.parent_level_invalid");
        await CreateAsync(Trade, Port("UYMVD", id));
        using var full = await PostAsync($"{Places}/{id}/deactivate", null, 1);
        await ShouldBeProblemAsync(full, HttpStatusCode.Conflict, "geo.place.has_children");
    }

    [Fact]
    public async Task Un_distrito_mal_colgado_se_mueve_a_su_provincia_y_recibe_otro_codigo()
    {
        RequireApi();
        var (province, other) = (await PlaceAsync("2504"), await PlaceAsync("2503"));
        var (id, url) = await CreateAsync(Places, District("250402", province));
        using (var scope = Fixture.Factory.Services.CreateScope())
        {
            // Como si se hubiera cargado bajo otra provincia, y con un esquema que el catálogo aún no trae.
            var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
            await context.GeoPlaces.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.ParentId, other).SetProperty(p => p.Path, "PE/25/2503/250402"), Ct);
            await context.Database.ExecuteSqlRawAsync(
                "INSERT INTO [mdm_geo].[CodeSchemes] ([Id],[Code],[Name],[Authority],[AppliesToCountry],[AppliesToAdministrativeDivision],[AppliesToLocality],[AppliesToTradeLocation],[ValuePattern],[MaxLength],[PrefixRuleId],[IsCanonical],[DefaultSourceLicenseId],[IsActive],[Version],[CreatedBy],[CreatedAt],[AuditTimeSpan]) "
                + "SELECT NEWID(),'PRUEBA-DIV','Prueba','Prueba',0,1,0,0,'^[A-Z]{{2}}-[0-9]{{1,3}}$',6,1,0,[Id],1,1,'prueba',SYSDATETIMEOFFSET(),'0' FROM [mdm_geo].[SourceLicenses] WHERE [Code] = 'ORG'", Ct);
        }

        using var inside = await PostAsync(url + "/move", new { newParentId = id, reason = "x" }, 1);
        await ShouldBeProblemAsync(inside, HttpStatusCode.UnprocessableEntity, "geo.place.cycle");
        using var silent = await PostAsync(url + "/move", new { newParentId = province }, 1);
        await ShouldBeProblemAsync(silent, HttpStatusCode.BadRequest, "validation.failed");
        await ChangeAsync(url + "/move", 1, new { newParentId = province, reason = "Se cargó bajo otra provincia" });
        (await GetAsync(url)).GetProperty("path").GetString().Should().Be("PE/25/2504/250402");

        using var unknown = await PostAsync(url + "/codes", new { schemeCode = "NO-HAY", value = "1", sourceCode = "ORG" }, 2);
        await ShouldBeProblemAsync(unknown, HttpStatusCode.UnprocessableEntity, "geo.scheme.unknown");
        using var current = await PostAsync(url + "/codes", new { schemeCode = "UBIGEO-INEI", value = "250403", sourceCode = "ORG" }, 2);
        await ShouldBeProblemAsync(current, HttpStatusCode.Conflict, "geo.code.current_exists");
        using var added = await PostAsync(url + "/codes", new { schemeCode = "PRUEBA-DIV", value = "pe-7", sourceCode = "ORG", validFrom = "2026-01-01" }, 2);
        added.StatusCode.Should().Be(HttpStatusCode.Created, await added.Content.ReadAsStringAsync(Ct));
        (await GetAsync(url + "/codes")).GetProperty("items").EnumerateArray().Select(c => c.GetProperty("value").GetString()).Should().BeEquivalentTo("250402", "PE-7");
        await ChangeAsync($"{Places}/{id}/deactivate", 3);
    }
}

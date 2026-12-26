using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>CO-05, PL-01, PL-02, PL-04, PL-06 y CD-01 de extremo a extremo (D-075), con Perú y Chile.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class PlacesE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string GeoUrl = "/api/v1/geo";
    private const string PlacesUrl = GeoUrl + "/places";

    [Theory]
    [InlineData("PE", "Distrito", "^[0-9]{5}$")]
    [InlineData("CL", "Comuna", "^[0-9]{7}$")]
    public async Task CO_05_da_la_escalera_de_cada_pais(string country, string addressLevel, string postal)
    {
        RequireApi();
        var url = $"{GeoUrl}/countries/{country}/territorial-schema";

        using var response = await SendAsync(new Call(HttpMethod.Get, url));
        using var again = await SendAsync(new Call(HttpMethod.Get, url) { IfNoneMatch = Quote(VersionOf(response)) });

        var schema = await JsonOf(response);
        schema.GetProperty("levels").EnumerateArray().Single(l => l.GetProperty("isAddressLevel").GetBoolean())
            .GetProperty("localLabel").GetString().Should().Be(addressLevel);
        schema.GetProperty("postalCodePattern").GetString().Should().Be(postal);
        again.StatusCode.Should().Be(HttpStatusCode.NotModified);
    }

    [Theory]
    [InlineData("PE", "False|locality,postalCode|Distrito|line1,locality")]
    [InlineData("CL", "False|postalCode,locality|Comuna|line1,locality")]
    [InlineData("BR", "True|locality|Ciudad|line1")]
    public async Task CO_08_da_el_formato_de_cada_pais_o_el_generico(string country, string expected)
    {
        RequireApi();
        var url = $"{GeoUrl}/countries/{country}/address-format";

        using var response = await SendAsync(new Call(HttpMethod.Get, url));
        using var again = await SendAsync(new Call(HttpMethod.Get, url) { IfNoneMatch = Quote(VersionOf(response)) });
        using var unknown = await SendAsync(new Call(HttpMethod.Get, GeoUrl + "/countries/ZZ/address-format"));

        var format = await JsonOf(response);
        var thirdLine = string.Join(',', format.GetProperty("lineOrder")[2].EnumerateArray().Select(f => f.GetString()));
        var required = string.Join(',', format.GetProperty("requiredFields").EnumerateArray().Select(f => f.GetString()));
        $"{format.GetProperty("isGeneric").GetBoolean()}|{thirdLine}|{format.GetProperty("labels").GetProperty("locality").GetString()}|{required}".Should().Be(expected);
        again.StatusCode.Should().Be(HttpStatusCode.NotModified);
        await ShouldBeProblemAsync(unknown, HttpStatusCode.NotFound, "common.not_found");
    }

    [Fact]
    public async Task CO_05_distingue_un_pais_sin_niveles_de_uno_que_no_esta()
    {
        RequireApi();

        using var brazil = await SendAsync(new Call(HttpMethod.Get, GeoUrl + "/countries/BR/territorial-schema"));
        using var unknown = await SendAsync(new Call(HttpMethod.Get, GeoUrl + "/countries/ZZ/territorial-schema"));

        await ShouldBeProblemAsync(brazil, HttpStatusCode.NotFound, "geo.country.schema_not_declared");
        await ShouldBeProblemAsync(unknown, HttpStatusCode.NotFound, "common.not_found");
    }

    [Fact]
    public async Task PL_01_busca_por_nombre_en_todos_los_paises_y_pagina_por_cursor()
    {
        RequireApi();

        var first = await GetAsync(PlacesUrl + "?name=santiago&limit=2&view=path");
        var second = await GetAsync(PlacesUrl + "?name=santiago&limit=2&view=path&cursor=" + Uri.EscapeDataString(first.GetProperty("nextCursor").GetString()!));

        var ids = first.GetProperty("items").EnumerateArray().Concat(second.GetProperty("items").EnumerateArray()).Select(i => i.GetProperty("id").GetGuid());
        ids.Should().HaveCount(4).And.OnlyHaveUniqueItems();
        first.GetProperty("hasMore").GetBoolean().Should().BeTrue();
        first.TryGetProperty("totalCount", out _).Should().BeFalse();
        first.GetProperty("items")[0].GetProperty("ancestors").GetArrayLength().Should().BePositive();
    }

    [Fact]
    public async Task PL_01_sin_cursor_pagina_por_desplazamiento_y_avisa_que_esta_en_retirada()
    {
        RequireApi();

        using var response = await SendAsync(new Call(HttpMethod.Get, PlacesUrl + "?countryCode=CL&level=1&pageSize=10&page=2"));

        response.Headers.GetValues("Deprecation").Should().Equal("true");
        var page = await JsonOf(response);
        page.GetProperty("totalCount").GetInt32().Should().Be(16);
        page.GetProperty("totalPages").GetInt32().Should().Be(2);
        page.GetProperty("items").GetArrayLength().Should().Be(6);
        page.GetProperty("items")[0].TryGetProperty("ancestors", out _).Should().BeFalse();
    }

    [Fact]
    public async Task PL_01_sin_acotar_dice_por_que_filtros_puede_empezar()
    {
        RequireApi();

        using var response = await SendAsync(new Call(HttpMethod.Get, PlacesUrl + "?type=Country&limit=10"));

        await ShouldBeProblemAsync(response, HttpStatusCode.UnprocessableEntity, "validation.filter_required");
        (await JsonOf(response)).GetProperty("requiredFilters").EnumerateArray().Select(f => f.GetString())
            .Should().Equal("name", "code", "pathPrefix", "parentId", "countryCode");
    }

    [Theory]
    [InlineData("?countryCode=CL&level=uno", "level")]
    [InlineData("?countryCode=CL&parentId=x", "parentId")]
    [InlineData("?countryCode=CL&asOf=25/12/2026", "asOf")]
    [InlineData("?countryCode=CL&usableForAddresses=si", "usableForAddresses")]
    [InlineData("?countryCode=CL&type=Comuna", "type")]
    [InlineData("?name=lima&nameMatch=contains", "nameMatch")]
    [InlineData("?countryCode=CL&view=full", "view")]
    [InlineData("/resolve", "value")]
    [InlineData("/resolve?value=15&view=todo", "view")]
    public async Task Un_parametro_ilegible_es_400_con_su_campo(string suffix, string field)
    {
        RequireApi();

        using var response = await SendAsync(new Call(HttpMethod.Get, PlacesUrl + suffix));

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await JsonOf(response)).GetProperty("errors").TryGetProperty(field, out _).Should().BeTrue(await response.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task PL_02_resuelve_un_codigo_y_si_es_de_dos_paises_pide_el_esquema()
    {
        RequireApi();

        var found = await GetAsync(PlacesUrl + "/resolve?value=150122");
        using var ambiguous = await SendAsync(new Call(HttpMethod.Get, PlacesUrl + "/resolve?value=15"));
        var arica = await GetAsync(PlacesUrl + "/resolve?value=15&scheme=CUT-CL");
        using var unknown = await SendAsync(new Call(HttpMethod.Get, PlacesUrl + "/resolve?value=999999"));

        found.GetProperty("place").GetProperty("displayPath").GetString().Should().Be("Miraflores › Lima › Lima › Perú");
        found.GetProperty("resolution").GetProperty("matchedCode").GetProperty("schemeCode").GetString().Should().Be("UBIGEO-INEI");
        await ShouldBeProblemAsync(ambiguous, HttpStatusCode.Conflict, "geo.code.ambiguous");
        (await JsonOf(ambiguous)).GetProperty("candidateSchemes").EnumerateArray().Select(s => s.GetString()).Should().Equal("CUT-CL", "UBIGEO-INEI");
        arica.GetProperty("place").GetProperty("officialName").GetString().Should().Be("Arica y Parinacota");
        await ShouldBeProblemAsync(unknown, HttpStatusCode.NotFound, "common.not_found");
    }

    [Fact]
    public async Task PL_04_da_cada_vista_con_lo_suyo_y_sin_inventar_desde_cuando()
    {
        RequireApi();
        var url = $"{PlacesUrl}/{await IdOfAsync("13120", "CUT-CL")}";

        var minimal = await GetAsync(url + "?view=minimal");
        var path = await GetAsync(url);
        var full = await GetAsync(url + "?view=full");
        using var again = await SendAsync(new Call(HttpMethod.Get, url) { IfNoneMatch = Quote(1) });

        minimal.TryGetProperty("path", out _).Should().BeFalse();
        path.GetProperty("levelLabel").GetString().Should().Be("Comuna");
        path.GetProperty("path").GetString().Should().Be("CL/13/131/13120");
        path.TryGetProperty("validFrom", out _).Should().BeFalse();
        path.TryGetProperty("codes", out _).Should().BeFalse();
        full.GetProperty("names")[0].GetProperty("name").GetString().Should().Be("Ñuñoa");
        full.GetProperty("codes")[0].GetProperty("source").GetProperty("version").GetString().Should().Be("Decreto 1115 de 2018");
        full.GetProperty("license").GetProperty("redistribution").GetString().Should().Be("InternalOnly");
        again.StatusCode.Should().Be(HttpStatusCode.NotModified);
    }

    [Fact]
    public async Task PL_06_y_CD_01_dan_los_nombres_y_los_codigos_y_un_lugar_que_no_esta_es_404()
    {
        RequireApi();
        var brazil = $"{PlacesUrl}/{await IdOfAsync("BR", "ISO-3166-1-A2")}";

        var names = await GetAsync(brazil + "/names");
        var codes = await GetAsync(brazil + "/codes");
        using var unknown = await SendAsync(new Call(HttpMethod.Get, $"{PlacesUrl}/{Guid.NewGuid()}/codes"));

        names.GetProperty("items").EnumerateArray().Select(n => n.GetProperty("name").GetString()).Should().Equal("Brasil", "Brazil");
        codes.GetProperty("items").EnumerateArray().Select(c => c.GetProperty("value").GetString()).Should().Equal("BR", "BRA", "076");
        await ShouldBeProblemAsync(unknown, HttpStatusCode.NotFound, "common.not_found");
    }

    private async Task<Guid> IdOfAsync(string code, string scheme) =>
        (await GetAsync($"{PlacesUrl}/resolve?value={code}&scheme={scheme}")).GetProperty("place").GetProperty("id").GetGuid();

    private async Task<JsonElement> GetAsync(string url)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, url));
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return await JsonOf(response);
    }
}

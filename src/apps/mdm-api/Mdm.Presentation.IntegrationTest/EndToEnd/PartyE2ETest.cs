using System.Globalization;
using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Socios de negocio (API-MDM-002, D-074) por HTTP real: rol por empresa, clasificación, propósitos, catálogos y listado.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class PartyE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Parties = PartiesUrl;

    private string TokenOfB => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.TenantB.ToString(), Subject = "adversario-b" });

    private object Body(string suffix, string ruc, params object[] roles) => PartyBody(Unique + suffix, ruc, roles);

    private Task<Partner> RegisterAsync(string suffix, params object[] roles) => CreatePartnerAsync(Unique + suffix, roles);

    private Task DoneAsync(Partner partner, HttpMethod method, string suffix) => ActAsync(partner, new Step(method, suffix));

    private async Task<Guid> AddAsync(Partner partner, string collection, object body)
    {
        using var response = await WriteAsync(partner, new Step(HttpMethod.Post, "/" + collection, body));
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await JsonOf(response)).GetProperty("id").GetGuid();
    }

    private async Task RejectedAsync(Partner partner, Step step, string code)
    {
        using var response = await WriteAsync(partner, step);
        var status = (await JsonOf(response)).GetProperty("status").GetInt32();
        await ShouldBeProblemAsync(response, (HttpStatusCode)status, code);
        status.Should().BeOneOf(409, 422);
    }

    private async Task<JsonElement> GetAsync(string url)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, url));
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return await JsonOf(response);
    }

    private static IEnumerable<string?> Codes(JsonElement page) => page.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("code").GetString());

    /// <summary>El Callao; su identificador es el mismo en toda base.</summary>
    private Guid _callao;

    private async Task<Guid> PlaceAsync(string code) => (await GetAsync("/api/v1/geo/places/resolve?value=" + code)).GetProperty("place").GetProperty("id").GetGuid();

    private async Task<object> SiteAsync(string code, params object[] purposes)
    {
        _callao = _callao == Guid.Empty ? await PlaceAsync("070101") : _callao;
        return Site(code, purposes);
    }

    private object Site(string code, params object[] purposes) => new
    {
        code,
        kindCode = "BRANCH",
        name = "Sede " + code,
        address = new { line1 = "Av. Argentina 100", countryCode = "PE", geoPlaceId = _callao },
        purposes,
    };

    [Fact]
    public async Task Un_cliente_lo_es_de_dos_empresas_del_grupo_a_la_vez()
    {
        RequireApi();
        var one = await RegisterAsync("E1", new { roleTypeCode = "INTERNAL_COMPANY" });
        var two = await RegisterAsync("E2", new { roleTypeCode = "INTERNAL_COMPANY" });
        var customer = await RegisterAsync("C", new { roleTypeCode = "CUSTOMER", companyPartyId = one.Id });

        await AddAsync(customer, "roles", new { roleTypeCode = "CUSTOMER", companyPartyId = two.Id });
        await RejectedAsync(customer, new Step(HttpMethod.Post, "/roles", new { roleTypeCode = "CUSTOMER" }), "party.role.overlap");
        await RejectedAsync(
            customer, new Step(HttpMethod.Post, "/roles", new { roleTypeCode = "SUPPLIER", companyPartyId = customer.Id }), "party.role.company_invalid");

        var roles = (await GetAsync(customer.Url + "/roles")).GetProperty("items").EnumerateArray().ToList();
        roles.Select(r => r.GetProperty("companyPartyId").GetGuid()).Should().BeEquivalentTo([one.Id, two.Id]);
        roles[0].GetProperty("companyParty").GetProperty("code").GetString().Should().StartWith(Unique);
        roles.Should().OnlyContain(r => r.GetProperty("isCurrent").GetBoolean());
    }

    [Fact]
    public async Task La_ficha_trae_todas_sus_partes_y_responde_304_si_no_cambio()
    {
        RequireApi();
        var partner = await RegisterAsync("A", new { roleTypeCode = "CUSTOMER" });
        await AddAsync(partner, "classifications", new { schemeCode = "LEGAL_FORM", value = "PE-SA", replacesCurrent = false });
        var site = await AddAsync(partner, "establishments", await SiteAsync("S1", new { purposeCode = "PICKUP", isDefault = false }, new { purposeCode = "FISCAL", isDefault = true }));

        var party = await GetAsync(partner.Url);

        party.GetProperty("version").GetInt64().Should().Be(3);
        party.GetProperty("identifiers")[0].GetProperty("value").GetString().Should().Be(partner.Ruc);
        party.GetProperty("classifications")[0].GetProperty("isCurrent").GetBoolean().Should().BeTrue();
        party.GetProperty("establishments")[0].GetProperty("address").GetProperty("formattedLines").EnumerateArray().Select(l => l.GetString())
            .Should().Equal("Av. Argentina 100", "Callao", "Callao, Callao");
        party.GetProperty("location").ValueKind.Should().Be(JsonValueKind.Null);
        party.GetProperty("businessUnits").GetArrayLength().Should().Be(0);
        var establishment = await GetAsync($"{partner.Url}/establishments/{site}");
        establishment.GetProperty("purposes").EnumerateArray().Select(p => p.GetProperty("purposeCode").GetString()).Should().Equal("FISCAL", "PICKUP");
        establishment.GetProperty("address").GetProperty("ubigeo").GetString().Should().Be("070101");

        using var cached = await SendAsync(new Call(HttpMethod.Get, partner.Url) { IfNoneMatch = Quote(3) });
        cached.StatusCode.Should().Be(HttpStatusCode.NotModified);
    }

    [Fact]
    public async Task La_misma_direccion_sirve_en_Peru_en_Chile_y_en_un_pais_sin_niveles()
    {
        RequireApi();
        var partner = await RegisterAsync("A");
        var (callao, nunoa) = (await PlaceAsync("070101"), await PlaceAsync("13120"));
        Step Open(string code, object address) => new(HttpMethod.Post, "/establishments", new { code, kindCode = "BRANCH", name = code, address });

        await RejectedAsync(partner, Open("X", new { line1 = "Av.", countryCode = "PE" }), "address.geo_place.required");
        await RejectedAsync(partner, Open("X", new { line1 = "Av.", countryCode = "CL" }), "address.geo_place.required");
        await RejectedAsync(partner, Open("X", new { line1 = "Av.", countryCode = "PE", geoPlaceId = nunoa }), "address.geo_place.country_mismatch");
        await RejectedAsync(partner, Open("X", new { line1 = "Av.", countryCode = "PE", geoPlaceId = await PlaceAsync("0701") }), "address.geo_place.not_address_level");
        await RejectedAsync(partner, Open("X", new { line1 = "Av.", countryCode = "PE", geoPlaceId = callao, district = "Ventanilla" }), "address.geo_place.text_mismatch");
        using var ubigeo = await WriteAsync(partner, Open("X", new { line1 = "Av.", countryCode = "BR", ubigeo = "070101" }));
        (await JsonOf(ubigeo)).GetProperty("errors").GetProperty("address.ubigeo")[0].GetString().Should().Be("validation.ubigeo_requires_pe");

        var chile = await AddAsync(partner, "establishments", new { code = "CL", kindCode = "BRANCH", name = "CL", address = new { line1 = "Av. Irarrázaval 1", countryCode = "CL", geoPlaceId = nunoa, postalCode = "7750000" } });
        var brazil = await AddAsync(partner, "establishments", new { code = "BR", kindCode = "BRANCH", name = "BR", address = new { line1 = "Rua Um", countryCode = "BR", localityText = "Santos", administrativeAreaText = "São Paulo" } });

        var linked = (await GetAsync($"{partner.Url}/establishments/{chile}")).GetProperty("address");
        linked.GetProperty("geoPlace").GetProperty("canonicalCode").GetProperty("schemeCode").GetString().Should().Be("CUT-CL");
        linked.GetProperty("ubigeo").ValueKind.Should().Be(JsonValueKind.Null);
        linked.GetProperty("formattedLines")[1].GetString().Should().Be("7750000 Ñuñoa");
        (await GetAsync($"{partner.Url}/establishments/{brazil}")).GetProperty("address").GetProperty("district").GetString().Should().Be("Santos");
    }

    [Fact]
    public async Task Sin_If_Match_428_con_uno_viejo_412_y_con_un_cuerpo_invalido_400()
    {
        RequireApi();
        var partner = await RegisterAsync("A");

        using var missing = await SendAsync(new Call(HttpMethod.Put, partner.Url) { Body = new { legalName = "X" } });
        using var stale = await SendAsync(new Call(HttpMethod.Put, partner.Url) { Body = new { legalName = "X" }, IfMatch = Quote(9) });
        using var invalid = await SendAsync(new Call(HttpMethod.Put, partner.Url) { Body = new { legalName = " " }, IfMatch = Quote(9) });

        await ShouldBeProblemAsync(missing, HttpStatusCode.PreconditionRequired, "precondition.required");
        await ShouldBeProblemAsync(stale, HttpStatusCode.PreconditionFailed, "precondition.failed");
        await ShouldBeProblemAsync(invalid, HttpStatusCode.BadRequest, "validation.failed");
        (await JsonOf(invalid)).GetProperty("errors").GetProperty("legalName")[0].GetString().Should().Be("validation.legal_name_required");
    }

    [Fact]
    public async Task Un_socio_cambia_de_nombre_y_sus_identificadores_se_listan()
    {
        RequireApi();
        var partner = await RegisterAsync("A");

        using var renamed = await WriteAsync(partner, new Step(HttpMethod.Put, string.Empty, new { legalName = "Nombre nuevo S.A.", tradeName = "Nuevo" }));

        renamed.StatusCode.Should().Be(HttpStatusCode.NoContent, await renamed.Content.ReadAsStringAsync(Ct));
        var party = await GetAsync(partner.Url);
        party.GetProperty("legalName").GetString().Should().Be("Nombre nuevo S.A.");
        party.GetProperty("tradeName").GetString().Should().Be("Nuevo");
        var identifier = (await GetAsync(partner.Url + "/identifiers")).GetProperty("items").EnumerateArray().Should().ContainSingle().Subject;
        identifier.GetProperty("value").GetString().Should().Be(partner.Ruc);
    }

    [Fact]
    public async Task El_mismo_RUC_se_repite_en_otro_tenant_pero_no_en_el_propio()
    {
        RequireApi();
        var partner = await RegisterAsync("A");

        using var repeated = await SendAsync(new Call(HttpMethod.Post, Parties) { Body = Body("B", partner.Ruc) });
        using var other = await SendAsync(new Call(HttpMethod.Post, Parties) { Body = Body("A", partner.Ruc), Token = TokenOfB });

        await ShouldBeProblemAsync(repeated, HttpStatusCode.Conflict, "party.identifier.duplicate");
        other.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Fact]
    public async Task Otro_tenant_no_lee_ni_lista_ni_cambia_un_socio()
    {
        RequireApi();
        var partner = await RegisterAsync("A", new { roleTypeCode = "INTERNAL_COMPANY" });

        using var read = await SendAsync(new Call(HttpMethod.Get, partner.Url) { Token = TokenOfB });
        using var list = await SendAsync(new Call(HttpMethod.Get, $"{Parties}?search={Unique}") { Token = TokenOfB });
        using var archive = await SendAsync(new Call(HttpMethod.Delete, partner.Url) { Token = TokenOfB, IfMatch = Quote(1) });
        using var asCompany = await SendAsync(new Call(HttpMethod.Post, Parties)
        {
            Token = TokenOfB, Body = Body("B", NewRuc(), new { roleTypeCode = "CUSTOMER", companyPartyId = partner.Id }),
        });

        await ShouldBeProblemAsync(read, HttpStatusCode.NotFound, "common.not_found");
        Codes(await JsonOf(list)).Should().BeEmpty();
        archive.StatusCode.Should().Be(HttpStatusCode.NotFound);
        await ShouldBeProblemAsync(asCompany, HttpStatusCode.UnprocessableEntity, "party.role.company_invalid");
        (await GetAsync(partner.Url)).GetProperty("version").GetInt64().Should().Be(1);
    }

    [Fact]
    public async Task Cada_operacion_exige_su_permiso()
    {
        RequireApi();
        var partner = await RegisterAsync("A");
        var reader = Fixture.Issue(new TokenSpec { Scopes = [TestJwtIssuer.ReadScope] });

        using var read = await SendAsync(new Call(HttpMethod.Get, partner.Url) { Token = reader });
        using var create = await SendAsync(new Call(HttpMethod.Post, Parties) { Token = reader, Body = Body("B", NewRuc()) });
        using var archive = await SendAsync(new Call(HttpMethod.Delete, partner.Url) { Token = reader, IfMatch = Quote(1) });
        using var anonymous = await SendAsync(new Call(HttpMethod.Get, "/api/v1/catalogs/party-role-types") { Anonymous = true });

        read.StatusCode.Should().Be(HttpStatusCode.OK);
        create.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        archive.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        anonymous.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    /// <summary>Lo que UMS da a cada perfil (<c>mdm-suite.json</c>): el analista ve y gestiona todo; el gestor, solo socios. Ninguno aprueba.</summary>
    private string TokenOfProfile(string profile) => Fixture.Issue(new TokenSpec
    {
        Subject = profile,
        Scopes = profile == "gestor"
            ? [TestJwtIssuer.ReadScope, TestJwtIssuer.ManageScope, TestJwtIssuer.GeographyReadScope]
            : [.. TestJwtIssuer.AllScopes.Where(s => !s.EndsWith(".approve", StringComparison.Ordinal))],
    });

    /// <summary>Un socio con todo lo que se puede vencer, terminar o cerrar, y las acciones reservadas al responsable en un orden que se puede seguir.</summary>
    private async Task<(Partner Partner, Guid Site, Step[] Reserved)> ReservedStepsAsync()
    {
        var partner = await RegisterAsync("R");
        var role = await AddAsync(partner, "roles", new { roleTypeCode = "CUSTOMER" });
        var identifier = await AddAsync(partner, "identifiers", new { countryCode = "PE", schemeCode = "PE-PARTIDA", value = NewRuc()[2..10] });
        var site = await AddSiteAsync(partner, "S1");
        return (partner, site,
        [
            new(HttpMethod.Post, $"/identifiers/{identifier}/expire"),
            new(HttpMethod.Post, $"/roles/{role}/terminate"),
            new(HttpMethod.Delete, $"/establishments/{site}"),
            new(HttpMethod.Post, "/suspend"),
            new(HttpMethod.Post, "/activate"),
            new(HttpMethod.Delete, string.Empty),
        ]);
    }

    private async Task DeniedAsync(Partner partner, (string Token, Step Step) attempt, (HttpStatusCode Status, string Code) expected)
    {
        using var response = await SendAsync(new Call(attempt.Step.Method, partner.Url + attempt.Step.Suffix) { Token = attempt.Token, IfMatch = Quote(partner.Version) });
        await ShouldBeProblemAsync(response, expected.Status, expected.Code);
    }

    [Theory]
    [InlineData("analista")]
    [InlineData("gestor")]
    public async Task Lo_reservado_al_responsable_da_403_a_quien_solo_gestiona_y_no_cambia_nada(string profile)
    {
        RequireApi();
        var (partner, _, reserved) = await ReservedStepsAsync();
        var token = TokenOfProfile(profile);

        foreach (var step in reserved)
        {
            // Cada acción se niega justo cuando el responsable sí podría hacerla: activar, con el socio suspendido.
            var before = (await GetAsync(partner.Url)).GetRawText();
            var trail = (await AuditTrailOfAsync(partner)).Count;
            await DeniedAsync(partner, (token, step), (HttpStatusCode.Forbidden, "auth.forbidden"));
            (await GetAsync(partner.Url)).GetRawText().Should().Be(before, step.Suffix);
            (await AuditTrailOfAsync(partner)).Should().HaveCount(trail);
            await ActAsync(partner, step);
        }

        (await GetAsync(partner.Url)).GetProperty("status").GetString().Should().Be("Archived");
    }

    [Fact]
    public async Task El_permiso_de_aprobar_de_otro_tenant_no_vale()
    {
        RequireApi();
        var (partner, _, reserved) = await ReservedStepsAsync();
        var before = (await GetAsync(partner.Url)).GetRawText();

        foreach (var step in reserved)
        {
            await DeniedAsync(partner, (TokenOfB, step), (HttpStatusCode.NotFound, "common.not_found"));
        }

        (await GetAsync(partner.Url)).GetRawText().Should().Be(before);
    }

    [Theory]
    [InlineData("analista")]
    [InlineData("gestor")]
    public async Task Quien_gestiona_sigue_desactivando_una_sede_y_terminando_una_clasificacion(string profile)
    {
        RequireApi();
        var (partner, site, _) = await ReservedStepsAsync();
        var form = await AddAsync(partner, "classifications", new { schemeCode = "LEGAL_FORM", value = "PE-SA" });
        var token = TokenOfProfile(profile);

        foreach (var suffix in new[] { $"/establishments/{site}/deactivate", $"/establishments/{site}/reactivate", $"/classifications/{form}/end" })
        {
            using var response = await SendAsync(new Call(HttpMethod.Post, partner.Url + suffix) { Token = token, IfMatch = Quote(partner.Version) });
            response.StatusCode.Should().Be(HttpStatusCode.NoContent, suffix);
            partner.Version = VersionOf(response);
        }
    }

    [Fact]
    public async Task Un_socio_y_sus_partes_recorren_su_ciclo()
    {
        RequireApi();
        var partner = await RegisterAsync("A");
        var role = await AddAsync(partner, "roles", new { roleTypeCode = "CUSTOMER" });
        await DoneAsync(partner, HttpMethod.Post, $"/roles/{role}/suspend");
        await DoneAsync(partner, HttpMethod.Post, $"/roles/{role}/activate");
        await DoneAsync(partner, HttpMethod.Post, $"/roles/{role}/terminate");
        var form = await AddAsync(partner, "classifications", new { schemeCode = "LEGAL_FORM", value = "PE-SA" });
        await RejectedAsync(partner, new Step(HttpMethod.Post, "/classifications", new { schemeCode = "LEGAL_FORM", value = "PE-SAC" }), "party.classification.overlap");
        await DoneAsync(partner, HttpMethod.Post, $"/classifications/{form}/end");
        var identifier = await AddAsync(partner, "identifiers", new { countryCode = "PE", schemeCode = "PE-PARTIDA", value = NewRuc()[2..10] });
        await DoneAsync(partner, HttpMethod.Post, $"/identifiers/{identifier}/expire");
        var billing = new { purposeCode = "BILLING", isDefault = true };
        var site = await AddAsync(partner, "establishments", await SiteAsync("S1", billing));
        await RejectedAsync(partner, new Step(HttpMethod.Post, "/establishments", await SiteAsync("S2", billing)), "establishment.purpose_default_exists");
        await DoneAsync(partner, HttpMethod.Post, $"/establishments/{site}/deactivate");
        await DoneAsync(partner, HttpMethod.Post, $"/establishments/{site}/reactivate");
        await DoneAsync(partner, HttpMethod.Delete, $"/establishments/{site}");
        await DoneAsync(partner, HttpMethod.Post, "/suspend");
        await RejectedAsync(partner, new Step(HttpMethod.Post, "/roles", new { roleTypeCode = "CUSTOMER" }), "party.not_active");
        await DoneAsync(partner, HttpMethod.Post, "/activate");
        await DoneAsync(partner, HttpMethod.Delete, string.Empty);
        await RejectedAsync(partner, new Step(HttpMethod.Post, "/activate"), "party.archived");

        var closed = await GetAsync(partner.Url + "/establishments?status=closed");
        closed.GetProperty("items").GetArrayLength().Should().Be(1);
        (await GetAsync(partner.Url + "/establishments?status=active")).GetProperty("items").GetArrayLength().Should().Be(0);
        (await GetAsync(partner.Url)).GetProperty("status").GetString().Should().Be("Archived");
    }

    [Fact]
    public async Task Lo_que_MDM_aun_no_guarda_se_rechaza_en_vez_de_perderse()
    {
        RequireApi();
        var partner = await RegisterAsync("A");
        var place = new { code = "S1", kindCode = "BRANCH", name = "S", address = new { line1 = "Av.", countryCode = "PE", geoPlaceId = Guid.NewGuid() } };

        await RejectedAsync(partner, new Step(HttpMethod.Post, "/establishments", place), "address.geo_place.not_found");
        await RejectedAsync(partner, new Step(HttpMethod.Put, string.Empty, new { legalName = "X", location = new { countryCode = "PE" } }), "party.location_not_supported");
        using var person = await SendAsync(new Call(HttpMethod.Post, Parties)
        {
            Body = new { type = "PERSON", code = Unique + "P", legalName = "P", primaryIdentifier = new { countryCode = "PE", schemeCode = "PE-DNI", value = "12345678" } },
        });

        await ShouldBeProblemAsync(person, HttpStatusCode.UnprocessableEntity, "party.person_not_supported");
    }

    [Fact]
    public async Task El_cursor_recorre_el_listado_sin_repetir_ni_saltar_en_cada_orden()
    {
        RequireApi();
        foreach (var suffix in new[] { "3", "1", "5", "2", "4" })
        {
            await RegisterAsync(suffix);
        }

        foreach (var sort in new[] { "code", "legalName", "createdAt", "updatedAt" })
        {
            foreach (var order in new[] { "asc", "desc" })
            {
                var seen = new List<string?>();
                string? cursor = null;
                do
                {
                    var page = await GetAsync($"{Parties}?search={Unique}&sortBy={sort}&sortOrder={order}&limit=2" + (cursor is null ? string.Empty : "&cursor=" + cursor));
                    seen.AddRange(Codes(page));
                    cursor = page.GetProperty("nextCursor").GetString();
                    page.GetProperty("hasMore").GetBoolean().Should().Be(cursor is not null);
                }
                while (cursor is not null && seen.Count < 20);

                seen.Should().HaveCount(5, $"{sort} {order}").And.OnlyHaveUniqueItems();
                if (sort is "code" or "legalName")
                {
                    seen.Should().Equal(order == "asc" ? seen.Order(StringComparer.Ordinal) : seen.OrderDescending(StringComparer.Ordinal));
                }
            }
        }

        var paged = await GetAsync($"{Parties}?search={Unique}&page=2&pageSize=2");
        paged.GetProperty("totalCount").GetInt32().Should().Be(5);
        Codes(paged).Should().Equal(Unique + "3", Unique + "4");
    }

    [Fact]
    public async Task El_listado_filtra_por_texto_sin_tildes_identificador_rol_pais_y_cambio()
    {
        RequireApi();
        var customer = await RegisterAsync("C", new { roleTypeCode = "CUSTOMER" });
        var supplier = await RegisterAsync("S", new { roleTypeCode = "SUPPLIER" });
        var (code, other) = (Unique + "C", Unique + "S");
        var since = Uri.EscapeDataString(DateTimeOffset.UtcNow.AddMinutes(-5).ToString("O", CultureInfo.InvariantCulture));

        Codes(await GetAsync($"{Parties}?search=COMPANIA {Unique}")).Should().Equal(code, other);
        Codes(await GetAsync($"{Parties}?search={customer.Ruc[..6]}-{customer.Ruc[6..]}")).Should().Equal(code);
        Codes(await GetAsync($"{Parties}?countryCode=PE&schemeCode=PE-RUC&identifierValue={supplier.Ruc}")).Should().Equal(other);
        Codes(await GetAsync($"{Parties}?search={Unique}&roleTypeCode=CUSTOMER,CARRIER&countryCode=PE&type=ORGANIZATION")).Should().Equal(code);
        Codes(await GetAsync($"{Parties}?search={Unique}&roleTypeCode=CUSTOMER&asOf=2019-01-01")).Should().BeEmpty();
        Codes(await GetAsync($"{Parties}?search={Unique}&updatedSince={since}")).Should().Equal(code, other);

        await DoneAsync(supplier, HttpMethod.Delete, string.Empty);
        Codes(await GetAsync($"{Parties}?search={Unique}")).Should().Equal(code);
        Codes(await GetAsync($"{Parties}?search={Unique}&status=Archived")).Should().Equal(other);
        var row = (await GetAsync($"{Parties}?search={Unique}&include=roles")).GetProperty("items")[0];
        row.GetProperty("roles")[0].GetProperty("roleTypeCode").GetString().Should().Be("CUSTOMER");
        row.GetProperty("primaryIdentifier").GetProperty("value").GetString().Should().Be(customer.Ruc);
        (await GetAsync($"{Parties}?search={Unique}")).GetProperty("items")[0].TryGetProperty("roles", out _).Should().BeFalse();
    }

    [Theory]
    [InlineData("", 422, "validation.filter_required")]
    [InlineData("?search=x&limit=500", 422, "validation.limit_out_of_range")]
    [InlineData("?updatedSince=2020-01-01T00:00:00Z", 422, "validation.range_exceeded")]
    [InlineData("?search=x&limit=muchos", 400, "validation.failed")]
    [InlineData("?search=x&asOf=ayer", 400, "validation.failed")]
    [InlineData("?search=x&include=todo", 400, "validation.failed")]
    [InlineData("?search=x&cursor=abc", 400, "validation.failed")]
    public async Task Una_consulta_invalida_dice_por_que(string query, int status, string code)
    {
        RequireApi();

        using var response = await SendAsync(new Call(HttpMethod.Get, Parties + query));

        await ShouldBeProblemAsync(response, (HttpStatusCode)status, code);
        (await JsonOf(response)).EnumerateObject().Select(p => p.Name).Should().Contain(
            code switch
            {
                "validation.filter_required" => "requiredFilters",
                "validation.limit_out_of_range" => "maxLimit",
                "validation.range_exceeded" => "maxDays",
                _ => "errors",
            });
    }

    [Fact]
    public async Task Los_catalogos_se_leen_con_su_uso_y_responden_304()
    {
        RequireApi();
        var roles = (await GetAsync("/api/v1/catalogs/party-role-types?partyType=ORGANIZATION")).GetProperty("items").EnumerateArray().ToList();
        roles.Should().HaveCount(15);
        roles.Single(r => r.GetProperty("code").GetString() == "CONSIGNEE").GetProperty("nature").GetString().Should().Be("TRANSACTIONAL");
        Codes(await GetAsync("/api/v1/catalogs/identifier-schemes?countryCode=EC")).Should().BeEmpty();
        Codes(await GetAsync("/api/v1/catalogs/identifier-schemes?countryCode=EC&includeInactive=true")).Should().Equal("EC-RUC");
        Codes(await GetAsync("/api/v1/catalogs/establishment-kinds")).Should().HaveCount(4);

        using var first = await SendAsync(new Call(HttpMethod.Get, "/api/v1/catalogs/party-classification-schemes"));
        using var second = await SendAsync(new Call(HttpMethod.Get, "/api/v1/catalogs/party-classification-schemes") { IfNoneMatch = first.Headers.ETag!.Tag });
        using var invalid = await SendAsync(new Call(HttpMethod.Get, "/api/v1/catalogs/party-role-types?partyType=X"));

        Codes(await JsonOf(first)).Should().BeEquivalentTo("LEGAL_FORM", "INDUSTRY", "PUBLIC_ENTITY");
        second.StatusCode.Should().Be(HttpStatusCode.NotModified);
        invalid.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    private const string Company = "/api/v1/tenant-company";

    /// <summary>Con versión la cambia (<c>If-Match</c>); con <c>0</c> la declara (<c>If-None-Match: *</c>).</summary>
    private Task<HttpResponseMessage> CompanyAsync(HttpMethod method, long? version, object? body = null) => SendAsync(new Call(method, Company)
    {
        Body = body,
        IfMatch = version > 0 ? Quote(version.Value) : null,
        IfNoneMatch = version == 0 ? "*" : null,
    });

    [Fact]
    public async Task La_empresa_del_tenant_se_vincula_se_cambia_se_lee_del_socio_y_se_quita()
    {
        RequireApi();
        var one = await RegisterAsync("T1", new { roleTypeCode = "INTERNAL_COMPANY" });
        var two = await RegisterAsync("T2", new { roleTypeCode = "INTERNAL_COMPANY" });
        var customer = await RegisterAsync("T3", new { roleTypeCode = "CUSTOMER" });
        (await GetAsync(Company)).GetProperty("partyId").ValueKind.Should().Be(JsonValueKind.Null);

        using var noPrecondition = await CompanyAsync(HttpMethod.Put, null, new { partyId = one.Id });
        await ShouldBeProblemAsync(noPrecondition, HttpStatusCode.PreconditionRequired, "precondition.required");
        using var noBody = await CompanyAsync(HttpMethod.Put, 0);
        noBody.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var notCompany = await CompanyAsync(HttpMethod.Put, 0, new { partyId = customer.Id });
        await ShouldBeProblemAsync(notCompany, HttpStatusCode.UnprocessableEntity, "tenant_company.party_not_eligible");
        using var unknown = await CompanyAsync(HttpMethod.Put, 0, new { partyId = Guid.NewGuid() });
        await ShouldBeProblemAsync(unknown, HttpStatusCode.UnprocessableEntity, "tenant_company.party_not_found");

        using var created = await CompanyAsync(HttpMethod.Put, 0, new { partyId = one.Id });
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync(Ct));
        var first = VersionOf(created);
        using var again = await CompanyAsync(HttpMethod.Put, 0, new { partyId = two.Id });
        again.StatusCode.Should().Be(HttpStatusCode.PreconditionFailed);
        using var changed = await CompanyAsync(HttpMethod.Put, first, new { partyId = two.Id });
        changed.StatusCode.Should().Be(HttpStatusCode.NoContent);
        VersionOf(changed).Should().Be(first + 1);

        // El vínculo no cambia al socio, y suspender al socio no falla ni quita el vínculo: la lectura avisa.
        var read = await GetAsync(Company);
        read.GetProperty("taxId").GetProperty("value").GetString().Should().Be(two.Ruc);
        read.GetProperty("isCurrentCompany").GetBoolean().Should().BeTrue();
        await DoneAsync(two, HttpMethod.Post, "/suspend");
        read = await GetAsync(Company);
        read.GetProperty("partyId").GetGuid().Should().Be(two.Id);
        read.GetProperty("isCurrentCompany").GetBoolean().Should().BeFalse();

        using var asOther = await SendAsync(new Call(HttpMethod.Get, Company) { Token = TokenOfB });
        (await JsonOf(asOther)).GetProperty("partyId").ValueKind.Should().Be(JsonValueKind.Null, "cada tenant lee la suya");

        using var stale = await CompanyAsync(HttpMethod.Delete, first);
        stale.StatusCode.Should().Be(HttpStatusCode.PreconditionFailed);
        using var removed = await CompanyAsync(HttpMethod.Delete, first + 1, new { reason = "Prueba" });
        removed.StatusCode.Should().Be(HttpStatusCode.NoContent);
        using var missing = await CompanyAsync(HttpMethod.Delete, first + 1);
        await ShouldBeProblemAsync(missing, HttpStatusCode.NotFound, "common.not_found");

        // Un vínculo nuevo no acepta los ETag del que se quitó.
        using var recreated = await CompanyAsync(HttpMethod.Put, 0, new { partyId = one.Id });
        recreated.StatusCode.Should().Be(HttpStatusCode.Created, await recreated.Content.ReadAsStringAsync(Ct));
        foreach (var old in new[] { first, first + 1 })
        {
            using var change = await CompanyAsync(HttpMethod.Put, old, new { partyId = one.Id });
            change.StatusCode.Should().Be(HttpStatusCode.PreconditionFailed);
            using var removal = await CompanyAsync(HttpMethod.Delete, old);
            removal.StatusCode.Should().Be(HttpStatusCode.PreconditionFailed);
        }
    }

    /// <summary>D-139: el asiento lleva el <c>trace-id</c> de la petición; si quien llama no manda ninguno, lo pone el servidor.</summary>
    [Fact]
    public async Task El_asiento_de_auditoria_lleva_la_correlacion_de_su_peticion()
    {
        RequireApi();
        const string trace = "4bf92f3577b34da6a3ce929d0e0e4736";
        var partner = await CreatePartnerAsync();
        Client.DefaultRequestHeaders.Add("traceparent", $"00-{trace}-00f067aa0ba902b7-01");
        await ActAsync(partner, new Step(HttpMethod.Post, "/suspend", new { reason = "Prueba" }));

        var trail = await AuditTrailOfAsync(partner);

        trail.Single(a => a.Action == "party.suspended").CorrelationId.Should().Be(trace);
        trail.Single(a => a.Action == "party.registered").CorrelationId.Should().MatchRegex("^[0-9a-f]{32}$").And.NotBe(trace);
    }
}

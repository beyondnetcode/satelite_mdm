using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Domain.TaxCatalogs;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// Mantenimiento de los códigos tributarios (SC-16 a SC-27 de API-MDM-004, D-119, D-135) por HTTP real y contra SQL Server. Los del Perú y los de Chile los
/// cuentan otras pruebas: aquí se crean en Ecuador, Bolivia y Colombia.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class TaxCatalogE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Affectations = "/api/v1/catalogs/tax-affectation-types";
    private const string Detractions = "/api/v1/catalogs/detraction-codes";

    private string InternalToken => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.InternalTenant.ToString() });

    private static object Rate(object? percent, string? from, string? to = null) => new { ratePercent = percent, validFrom = from, validTo = to };

    private static object Body(string code, string official, params object[] rates) =>
        new { code, countryCode = code.Trim()[..2].ToUpperInvariant(), officialCode = official, name = " Código de prueba ", rates };

    private Call Post(string root, object body) => new(HttpMethod.Post, root) { Body = body, Token = InternalToken };

    private Call Put(string url, long version, object body) => new(HttpMethod.Put, url) { Body = body, IfMatch = Quote(version), Token = InternalToken };

    private Call Act(string url, long version) => new(HttpMethod.Post, url) { IfMatch = Quote(version), Token = InternalToken };

    private async Task<string> CreateAsync(string root, object body)
    {
        using var response = await SendAsync(Post(root, body));
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        VersionOf(response).Should().Be(1);
        var created = await JsonOf(response);
        created.GetProperty("version").GetInt64().Should().Be(1);
        var url = response.Headers.Location!.ToString();
        url.Should().EndWith($"{root}/{created.GetProperty("countryCode").GetString()}/{created.GetProperty("code").GetString()}");
        return url;
    }

    private async Task<long> WrittenAsync(Call call)
    {
        using var response = await SendAsync(call);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
        return VersionOf(response);
    }

    private async Task RejectedAsync(Call call, HttpStatusCode status, string code)
    {
        using var response = await SendAsync(call);
        await ShouldBeProblemAsync(response, status, code);
    }

    private async Task InvalidAsync(Call call, string field, string code)
    {
        using var response = await SendAsync(call);
        await ShouldBeProblemAsync(response, HttpStatusCode.BadRequest, "validation.failed");
        (await JsonOf(response)).GetProperty("errors").GetProperty(field).EnumerateArray().Select(e => e.GetString()).Should().Equal(code);
    }

    private async Task<JsonElement> ReadAsync(string url)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, url));
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return await JsonOf(response);
    }

    [Fact]
    public async Task Un_codigo_de_detraccion_nace_desactivado_cambia_sus_tramos_y_se_activa()
    {
        RequireApi();
        var url = await CreateAsync(Detractions, Body(" ec-019 ", "019", Rate(4, "2026-07-01"), Rate(10.5, "2018-04-01", "2026-06-30")));
        var created = await ReadAsync(url);
        (created.GetProperty("isActive").GetBoolean(), created.GetProperty("seeded").GetBoolean(), created.GetProperty("name").GetString()).Should().Be((false, false, "Código de prueba"));
        created.GetProperty("rates").EnumerateArray().Select(r => r.GetProperty("ratePercent").GetDecimal()).Should().Equal(10.5m, 4m);
        created.GetProperty("ratePercent").GetDecimal().Should().Be(4m);

        (await WrittenAsync(Put(url, 1, new { code = "ec-019", name = "Otro nombre", rates = new[] { Rate(3, "2018-04-01") } }))).Should().Be(2);
        (await WrittenAsync(Act(url + "/activate", 2))).Should().Be(3);
        (await WrittenAsync(Act(url + "/deactivate", 3))).Should().Be(4);
        (await WrittenAsync(Put(url, 4, new { name = "Otro nombre", rates = Array.Empty<object>(), active = true }))).Should().Be(5);

        var changed = await ReadAsync(url);
        (changed.GetProperty("name").GetString(), changed.GetProperty("isActive").GetBoolean()).Should().Be(("Otro nombre", true));
        (changed.GetProperty("rates").GetArrayLength(), changed.GetProperty("ratePercent").ValueKind).Should().Be((0, JsonValueKind.Null));
        changed.GetProperty("firstActivatedAt").GetDateTimeOffset().Should().BeCloseTo(DateTimeOffset.UtcNow, TimeSpan.FromMinutes(5));
        using (var cached = await SendAsync(new Call(HttpMethod.Get, url) { IfNoneMatch = Quote(5) }))
        {
            cached.StatusCode.Should().Be(HttpStatusCode.NotModified);
        }

        using var scope = Fixture.Factory.Services.CreateScope();
        var id = TaxCatalogEntry.IdOf(new TaxCatalogKey(TaxCatalogKind.DetractionCode, "EC", "EC-019"));
        var trail = await scope.ServiceProvider.GetRequiredService<MdmDbContext>().AuditEntries.IgnoreQueryFilters()
            .Where(a => a.OrganizationId == id).OrderBy(a => a.OccurredAt).Select(a => a.Action).ToListAsync(Ct);
        trail.Should().Equal(
            "detraction_code.registered", "detraction_code.changed", "detraction_code.activated", "detraction_code.deactivated", "detraction_code.changed");
    }

    [Theory]
    [InlineData(Affectations, "tax_affectation_type", "BO")]
    [InlineData(Detractions, "detraction_code", "CO")]
    public async Task Cada_error_llega_con_su_estado_y_en_su_orden(string root, string prefix, string country)
    {
        RequireApi();
        var isDetraction = root == Detractions;
        object New(string code, string official) => new { code, countryCode = country, officialCode = official, name = "X" };
        object Change(string? code) => isDetraction ? new { code, name = "X", rates = new[] { Rate(200, "2026-01-01") } } : new { code, name = "X" };
        var url = await CreateAsync(root, New(country + "-1", "1"));
        var other = country + "-2";

        await RejectedAsync(Post(root, New(country + "-1", "2")), HttpStatusCode.Conflict, prefix + ".code_not_unique");
        await RejectedAsync(Post(root, New(other, "1")), HttpStatusCode.Conflict, prefix + ".official_code_not_unique");
        await RejectedAsync(Post(root, New("PE-1", "1")), HttpStatusCode.UnprocessableEntity, prefix + ".code_invalid");
        await RejectedAsync(Post(root, New(other, "1-0")), HttpStatusCode.UnprocessableEntity, prefix + ".official_code_invalid");
        await InvalidAsync(Post(root, new { code = other, countryCode = country, name = "X" }), "officialCode", "validation.official_code_required");
        await InvalidAsync(Put(url, 9, new { name = "X", officialCode = "2" }), "officialCode", "validation.field_not_allowed");
        await InvalidAsync(Put(url, 9, new { name = "X", countryCode = country }), "countryCode", "validation.field_not_allowed");
        await RejectedAsync(Put($"{root}/{country}/{other}", 9, Change(other)), HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(Put(url, 9, Change(other)), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(Put(url, 1, Change(other)), HttpStatusCode.UnprocessableEntity, prefix + ".code_immutable");
        await RejectedAsync(Act(url + "/deactivate", 1), HttpStatusCode.Conflict, prefix + ".already_inactive");
        await RejectedAsync(new Call(HttpMethod.Post, url + "/activate") { Token = InternalToken }, HttpStatusCode.PreconditionRequired, "precondition.required");
        (await WrittenAsync(Act(url + "/activate", 1))).Should().Be(2);
        await RejectedAsync(Act(url + "/activate", 2), HttpStatusCode.Conflict, prefix + ".already_active");
        foreach (var missing in new[] { $"{root}/PE/{country}-1", $"{root}/{country}/{country.ToLowerInvariant()}-1", $"{root}/{country}/{country}-1%20" })
        {
            using var response = await SendAsync(new Call(HttpMethod.Get, missing));
            response.StatusCode.Should().Be(HttpStatusCode.NotFound, missing);
        }
    }

    [Fact]
    public async Task Los_tramos_dicen_cual_esta_mal_y_solo_son_de_la_detraccion()
    {
        RequireApi();
        var url = await CreateAsync(Detractions, Body("EC-020", "020"));
        Call Change(params object[] rates) => Put(url, 1, new { name = "X", rates });

        await InvalidAsync(Put(url, 1, new { name = "X" }), "rates", "validation.required");
        await InvalidAsync(Change(Rate(1, "2026-01-01"), Rate(null, "2026-01-01")), "rates[1].ratePercent", "validation.required");
        await InvalidAsync(Change(Rate(1, "2026-01-02", "2026-01-01")), "rates[0].validTo", "validation.valid_to_before_valid_from");
        await RejectedAsync(Change(Rate(12.345, "2026-01-01")), HttpStatusCode.UnprocessableEntity, "detraction_code.rate_invalid");
        await RejectedAsync(Change(Rate(1, "2026-01-01", "2026-06-30"), Rate(2, "2026-06-30")), HttpStatusCode.UnprocessableEntity, "detraction_code.rates_overlap");
        await InvalidAsync(Post(Affectations, Body("EC-20", "20", Rate(1, "2026-01-01"))), "rates", "validation.field_not_allowed");
        (await ReadAsync(url)).GetProperty("version").GetInt64().Should().Be(1);
    }

    /// <summary>INV-SRV-05 y D-119: lo que ya usa el código lo conserva; un tratamiento nuevo y una activación pendiente, no.</summary>
    [Fact]
    public async Task Desactivar_un_codigo_no_toca_los_servicios_pero_impide_publicarlo()
    {
        RequireApi();
        var url = await CreateAsync(Affectations, new { code = "EC-77", countryCode = "EC", officialCode = "77", name = "Afecto", active = true });
        object Treatment(string from) => new { countryCode = "EC", taxAffectationTypeCode = "EC-77", validFrom = from };
        object Draft(string code) => new
        {
            code, name = "Flete", categoryCode = "TRANSPORT", unitOfMeasureCode = "DAY", validFrom = "2026-01-01",
            usages = new[] { new { kind = "SALE", taxTreatments = new[] { Treatment("2026-01-01") } } },
        };
        async Task<string> DraftAsync(string code)
        {
            using var response = await SendAsync(new Call(HttpMethod.Post, "/api/v1/services") { Body = Draft(code) });
            response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
            return response.Headers.Location!.ToString();
        }

        async Task<Call> StepAsync(string service, string suffix) =>
            new(HttpMethod.Post, service + suffix) { IfMatch = Quote((await ReadAsync(service)).GetProperty("version").GetInt64()) };
        var approver = Fixture.Issue(new TokenSpec { Subject = "segunda-persona" });
        var (published, pending) = (await DraftAsync("T1" + Unique), await DraftAsync("T2" + Unique));
        foreach (var service in new[] { published, pending })
        {
            await WrittenAsync(await StepAsync(service, "/activation-request"));
        }

        await WrittenAsync(await StepAsync(published, "/activation-request/approve") with { Token = approver });
        (await WrittenAsync(Put(url, 1, new { name = "Afecto corregido" }))).Should().Be(2);
        (await ReadAsync(url)).GetProperty("name").GetString().Should().Be("Afecto corregido");
        (await WrittenAsync(Act(url + "/deactivate", 2))).Should().Be(3);

        var kept = await ReadAsync(published);
        kept.GetProperty("status").GetString().Should().Be("Active");
        kept.GetProperty("usages")[0].GetProperty("taxTreatments")[0].GetProperty("taxAffectationTypeCode").GetString().Should().Be("EC-77");
        await RejectedAsync(await StepAsync(pending, "/activation-request/approve") with { Token = approver }, HttpStatusCode.Conflict, "service.activation.requirements_unmet");
        using var refused = await SendAsync(new Call(HttpMethod.Post, "/api/v1/services") { Body = Draft("T3" + Unique) });
        await ShouldBeProblemAsync(refused, HttpStatusCode.Conflict, "service.tax_treatment.affectation_inactive");

        // Bloquear y desbloquear no es elegirlo de nuevo.
        await WrittenAsync(await StepAsync(published, "/usages/SALE/block"));
        await WrittenAsync(await StepAsync(published, "/usages/SALE/unblock"));
    }

    /// <summary>G-785: un uso que se bloqueó en el borrador no estaba publicado; abrirlo es publicarlo por primera vez.</summary>
    [Fact]
    public async Task Un_uso_bloqueado_desde_el_borrador_no_se_abre_con_un_codigo_desactivado()
    {
        RequireApi();
        var url = await CreateAsync(Affectations, new { code = "EC-79", countryCode = "EC", officialCode = "79", name = "Afecto", active = true });
        object Usage(string kind) => new { kind, taxTreatments = new[] { new { countryCode = "EC", taxAffectationTypeCode = "EC-79", validFrom = "2026-01-01" } } };
        using var created = await SendAsync(new Call(HttpMethod.Post, "/api/v1/services")
        {
            Body = new
            {
                code = "P1" + Unique, name = "Flete", categoryCode = "TRANSPORT", unitOfMeasureCode = "DAY", validFrom = "2026-01-01",
                usages = new[] { Usage("SALE"), Usage("PURCHASE") },
            },
        });
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync(Ct));
        var service = created.Headers.Location!.ToString();
        async Task<Call> StepAsync(string suffix) =>
            new(HttpMethod.Post, service + suffix) { IfMatch = Quote((await ReadAsync(service)).GetProperty("version").GetInt64()) };
        await WrittenAsync(await StepAsync("/usages/PURCHASE/block"));
        await WrittenAsync(await StepAsync("/activation-request"));
        await WrittenAsync(await StepAsync("/activation-request/approve") with { Token = Fixture.Issue(new TokenSpec { Subject = "segunda-persona" }) });
        await WrittenAsync(Act(url + "/deactivate", 1));

        using (var refused = await SendAsync(await StepAsync("/usages/PURCHASE/unblock")))
        {
            await ShouldBeProblemAsync(refused, HttpStatusCode.Conflict, "service.activation.requirements_unmet");
            var problem = await JsonOf(refused);
            problem.GetProperty("unmetRequirements").EnumerateArray().Select(r => r.GetString()).Should().Equal("tax_code_inactive");
            problem.GetProperty("usageKinds").EnumerateArray().Select(k => k.GetString()).Should().Equal("PURCHASE");
        }

        await WrittenAsync(Act(url + "/activate", 2));
        await WrittenAsync(await StepAsync("/usages/PURCHASE/unblock"));
    }

    /// <summary>G-807 y G-806: la marca dice quién y cuándo, y corregir un tramo vencido la retira y deja los valores de antes y de después.</summary>
    [Theory]
    [InlineData(Affectations, "tax_affectation_type", "BO-31")]
    [InlineData(Detractions, "detraction_code", "CO-31")]
    public async Task Contrastar_un_codigo_dice_quien_y_cuando_y_editarlo_lo_retira(string root, string prefix, string code)
    {
        RequireApi();
        var isDetraction = root == Detractions;
        object[] Rates(object percent) => [Rate(percent, "2018-04-01", "2019-12-31"), Rate(4, "2020-01-01")];
        object New() => isDetraction
            ? new { code, countryCode = code[..2], officialCode = code[3..], name = "Código", rates = Rates(10) }
            : new { code, countryCode = code[..2], officialCode = code[3..], name = "Código" };
        var url = await CreateAsync(root, New());
        (await ReadAsync(url)).GetProperty("verifiedAt").ValueKind.Should().Be(JsonValueKind.Null);

        await RejectedAsync(new Call(HttpMethod.Post, url + "/verify") { Token = InternalToken }, HttpStatusCode.PreconditionRequired, "precondition.required");
        await RejectedAsync(Act(url + "/verify", 9), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(Act($"{root}/{code[..2]}/{code}9/verify", 1), HttpStatusCode.NotFound, "common.not_found");
        (await WrittenAsync(Act(url + "/verify", 1))).Should().Be(2);
        await RejectedAsync(Act(url + "/verify", 2), HttpStatusCode.Conflict, prefix + ".already_verified");

        var verified = await ReadAsync(url);
        verified.GetProperty("verifiedAt").GetDateTimeOffset().Should().BeCloseTo(DateTimeOffset.UtcNow, TimeSpan.FromMinutes(5));
        verified.GetProperty("verifiedBy").GetString().Should().NotBeNullOrWhiteSpace();
        verified.GetProperty("seeded").GetBoolean().Should().BeFalse();

        await WrittenAsync(Put(url, 2, isDetraction ? new { name = "Código", rates = Rates(9) } : new { name = "Código corregido" }));
        var changed = await ReadAsync(url);
        (changed.GetProperty("verifiedAt").ValueKind, changed.GetProperty("verifiedBy").ValueKind).Should().Be((JsonValueKind.Null, JsonValueKind.Null));

        using var scope = Fixture.Factory.Services.CreateScope();
        var last = await scope.ServiceProvider.GetRequiredService<MdmDbContext>().AuditEntries.IgnoreQueryFilters()
            .Where(a => a.SubjectCode == code).OrderByDescending(a => a.OccurredAt).FirstAsync(Ct);
        (last.Action, last.ActorId).Should().Be((prefix + ".changed", verified.GetProperty("verifiedBy").GetString()!));
        last.ValuesBefore.Should().Contain("\"verifiedAt\"").And.NotContain("verifiedBy").And.Contain("\"name\":\"Código\"");
        last.ValuesAfter.Should().NotContain("\"verifiedAt\"").And.NotContain("verifiedBy");
        if (isDetraction)
        {
            JsonDocument.Parse(last.ValuesBefore!).RootElement.GetProperty("rates")[0].GetProperty("ratePercent").GetDecimal().Should().Be(10m);
            JsonDocument.Parse(last.ValuesAfter!).RootElement.GetProperty("rates")[0].GetProperty("ratePercent").GetDecimal().Should().Be(9m);
        }
    }

    [Fact]
    public async Task Un_tenant_cliente_los_lee_pero_no_los_cambia_aunque_pueda_aprobar()
    {
        RequireApi();
        foreach (var url in new[] { Affectations + "/PE/PE-10", Detractions + "/PE/PE-037" })
        {
            (await ReadAsync(url)).GetProperty("seeded").GetBoolean().Should().BeTrue();
            await RejectedAsync(new Call(HttpMethod.Put, url) { Body = new { name = "X" }, IfMatch = Quote(1) }, HttpStatusCode.Forbidden, "auth.forbidden");
            await RejectedAsync(new Call(HttpMethod.Post, url + "/deactivate") { IfMatch = Quote(1) }, HttpStatusCode.Forbidden, "auth.forbidden");
            await RejectedAsync(new Call(HttpMethod.Post, url + "/verify") { IfMatch = Quote(1) }, HttpStatusCode.Forbidden, "auth.forbidden");
        }

        await RejectedAsync(new Call(HttpMethod.Post, Detractions) { Body = Body("EC-9", "9") }, HttpStatusCode.Forbidden, "auth.forbidden");
    }
}

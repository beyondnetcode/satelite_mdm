using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Servicios (S-01 a S-21 de API-MDM-004, D-111) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class ServiceE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Root = "/api/v1/services";

    private string Approver => Fixture.Issue(new TokenSpec { Subject = "segunda-persona" });

    private static object Treatment(string code = "PE-10", string from = "2026-01-01") => new { countryCode = "PE", taxAffectationTypeCode = code, validFrom = from };

    private static object Usage(string kind) => new { kind, taxTreatments = new[] { Treatment() } };

    private static object Body(string code) => new
    {
        code,
        name = "Distribución",
        categoryCode = "TRANSPORT",
        unitOfMeasureCode = "DAY",
        validFrom = "2026-01-01",
        usages = new[] { Usage("SALE") },
    };

    private static object Changes(string name, bool integrated = false) => new
    {
        name,
        invoiceDescription = (string?)null,
        categoryCode = "TRANSPORT",
        unitOfMeasureCode = "DAY",
        additionalDataProfileCode = (string?)null,
        isIntegratedLogisticsService = integrated,
        validFrom = "2026-01-01",
        validTo = (string?)null,
    };

    private async Task<Guid> DraftAsync(string code)
    {
        using var response = await SendAsync(new Call(HttpMethod.Post, Root) { Body = Body(code) });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var id = (await JsonOf(response)).GetProperty("id").GetGuid();
        response.Headers.Location!.ToString().Should().Be($"{Root}/{id}");
        VersionOf(response).Should().Be(3);
        return id;
    }

    /// <summary>Escribe con la versión vigente y devuelve la respuesta.</summary>
    private async Task<HttpResponseMessage> WriteAsync(Guid id, Step step, string? token = null)
    {
        var version = (await ReadAsync(id)).GetProperty("version").GetInt64();
        return await SendAsync(new Call(step.Method, $"{Root}/{id}{step.Suffix}") { Body = step.Body, IfMatch = Quote(version), Token = token });
    }

    private async Task DoneAsync(Guid id, Step step, string? token = null)
    {
        using var response = await WriteAsync(id, step, token);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
        VersionOf(response).Should().Be((await ReadAsync(id)).GetProperty("version").GetInt64());
    }

    private async Task<JsonElement> RejectedAsync(Guid id, Step step, (HttpStatusCode Status, string Code) expected)
    {
        using var response = await WriteAsync(id, step);
        await ShouldBeProblemAsync(response, expected.Status, expected.Code);
        return await JsonOf(response);
    }

    private async Task<JsonElement> ReadAsync(Guid id)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, $"{Root}/{id}"));
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return await JsonOf(response);
    }

    private async Task ActivateAsync(Guid id)
    {
        await DoneAsync(id, new Step(HttpMethod.Post, "/activation-request", new { comment = "Listo" }));
        await DoneAsync(id, new Step(HttpMethod.Post, "/activation-request/approve"), Approver);
    }

    [Fact]
    public async Task Un_servicio_nace_se_activa_con_otra_persona_y_se_descontinua()
    {
        RequireApi();
        var id = await DraftAsync("vida " + Unique);
        (await ReadAsync(id)).GetProperty("code").GetString().Should().Be("VIDA-" + Unique);

        await DoneAsync(id, new Step(HttpMethod.Put, string.Empty, Changes("Otro nombre", integrated: true)));
        await DoneAsync(id, new Step(HttpMethod.Post, "/activation-request"));
        await RejectedAsync(id, new Step(HttpMethod.Post, "/activation-request/approve"), (HttpStatusCode.Forbidden, "service.activation.self_approval"));
        await DoneAsync(id, new Step(HttpMethod.Post, "/activation-request/reject", new { reason = "Falta un dato" }), Approver);
        await DoneAsync(id, new Step(HttpMethod.Post, "/activation-request"));
        await DoneAsync(id, new Step(HttpMethod.Delete, "/activation-request", new { reason = "Espera" }));
        await ActivateAsync(id);
        await DoneAsync(id, new Step(HttpMethod.Post, "/block", new { reason = "Revisión" }));
        await DoneAsync(id, new Step(HttpMethod.Post, "/unblock"));
        await RejectedAsync(id, new Step(HttpMethod.Post, "/discontinue"), (HttpStatusCode.BadRequest, "validation.failed"));
        await DoneAsync(id, new Step(HttpMethod.Post, "/discontinue", new { reason = "Ya no se presta" }));

        var ended = await ReadAsync(id);
        (ended.GetProperty("status").GetString(), ended.GetProperty("activatedBy").GetString()).Should().Be(("Discontinued", "segunda-persona"));
        await RejectedAsync(id, new Step(HttpMethod.Post, "/block"), (HttpStatusCode.Conflict, "service.discontinued"));

        using var history = await SendAsync(new Call(HttpMethod.Get, $"{Root}/{id}/history?limit=3"));
        var page = await JsonOf(history);
        page.GetProperty("items").EnumerateArray().Select(e => e.GetProperty("eventType").GetString()).Should().Equal("ServiceDiscontinued", "ServiceUnblocked", "ServiceBlocked");
        page.GetProperty("hasMore").GetBoolean().Should().BeTrue();

        using var scope = Fixture.Factory.Services.CreateScope();
        var trail = await scope.ServiceProvider.GetRequiredService<MdmDbContext>().AuditEntries.IgnoreQueryFilters()
            .Where(a => a.OrganizationId == id).OrderBy(a => a.OccurredAt).Select(a => a.Action).ToListAsync(Ct);
        trail.Should().HaveCount(11).And.StartWith("service.drafted").And.EndWith("service.discontinued");
    }

    [Fact]
    public async Task Los_usos_y_los_tratamientos_se_mantienen_uno_a_uno()
    {
        RequireApi();
        var id = await DraftAsync("USOS-" + Unique);
        using (var added = await WriteAsync(id, new Step(HttpMethod.Post, "/usages", Usage("PURCHASE"))))
        {
            added.StatusCode.Should().Be(HttpStatusCode.Created, await added.Content.ReadAsStringAsync(Ct));
            (await JsonOf(added)).GetProperty("kind").GetString().Should().Be("PURCHASE");
            added.Headers.Location!.ToString().Should().Be($"{Root}/{id}/usages/PURCHASE");
        }

        await DoneAsync(id, new Step(HttpMethod.Put, "/usages/PURCHASE", new { requiredSupplierRoleTypeCode = "CARRIER" }));
        await RejectedAsync(id, new Step(HttpMethod.Put, "/usages/SALE", new { requiredSupplierRoleTypeCode = "CARRIER" }), (HttpStatusCode.UnprocessableEntity, "service.usage.supplier_role_only_purchase"));
        await DoneAsync(id, new Step(HttpMethod.Post, "/usages/PURCHASE/block"));
        await DoneAsync(id, new Step(HttpMethod.Post, "/usages/PURCHASE/unblock"));
        await DoneAsync(id, new Step(HttpMethod.Delete, "/usages/PURCHASE"));
        await RejectedAsync(id, new Step(HttpMethod.Delete, "/usages/SALE"), (HttpStatusCode.Conflict, "service.usage.last_one"));
        await RejectedAsync(id, new Step(HttpMethod.Post, "/usages/SALE/tax-treatments", Treatment()), (HttpStatusCode.Conflict, "service.tax_treatment.overlap"));

        var first = (await ReadAsync(id)).GetProperty("usages")[0].GetProperty("taxTreatments")[0].GetProperty("id").GetGuid();
        await DoneAsync(id, new Step(HttpMethod.Post, $"/usages/SALE/tax-treatments/{first}/end", new { validTo = "2026-06-30" }));
        Guid second;
        using (var added = await WriteAsync(id, new Step(HttpMethod.Post, "/usages/SALE/tax-treatments", Treatment("PE-20", "2026-07-01"))))
        {
            added.StatusCode.Should().Be(HttpStatusCode.Created, await added.Content.ReadAsStringAsync(Ct));
            second = (await JsonOf(added)).GetProperty("id").GetGuid();
        }

        await DoneAsync(id, new Step(HttpMethod.Delete, $"/usages/SALE/tax-treatments/{second}"));
        await RejectedAsync(id, new Step(HttpMethod.Delete, $"/usages/SALE/tax-treatments/{second}"), (HttpStatusCode.NotFound, "common.not_found"));
        using var unknownKind = await WriteAsync(id, new Step(HttpMethod.Post, "/usages/RENT/block"));
        unknownKind.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Un_uso_publicado_sin_tributacion_no_se_desbloquea_hasta_que_la_tiene()
    {
        RequireApi();
        var id = await DraftAsync("SIN-" + Unique);
        await ActivateAsync(id);
        var treatment = (await ReadAsync(id)).GetProperty("usages")[0].GetProperty("taxTreatments")[0].GetProperty("id").GetGuid();
        await DoneAsync(id, new Step(HttpMethod.Post, "/usages/SALE/block"));
        await DoneAsync(id, new Step(HttpMethod.Post, $"/usages/SALE/tax-treatments/{treatment}/end", new { validTo = "2026-01-31" }));

        var unmet = await RejectedAsync(id, new Step(HttpMethod.Post, "/usages/SALE/unblock"), (HttpStatusCode.Conflict, "service.activation.requirements_unmet"));

        unmet.GetProperty("unmetRequirements").EnumerateArray().Select(r => r.GetString()).Should().Equal("usage_tax_treatment_missing");
        unmet.GetProperty("usageKinds").EnumerateArray().Select(k => k.GetString()).Should().Equal("SALE");
        using (var added = await WriteAsync(id, new Step(HttpMethod.Post, "/usages/SALE/tax-treatments", Treatment(from: "2026-02-01"))))
        {
            added.StatusCode.Should().Be(HttpStatusCode.Created, await added.Content.ReadAsStringAsync(Ct));
        }

        await DoneAsync(id, new Step(HttpMethod.Post, "/usages/SALE/unblock"));
    }

    /// <summary>G-785: quien cambió el borrador tampoco lo decide, aunque otro lo creara y otro lo pidiera; retirar y volver a pedir no lo borra.</summary>
    [Fact]
    public async Task Quien_edito_el_borrador_no_lo_aprueba_ni_lo_rechaza()
    {
        RequireApi();
        string TokenOf(string subject) => Fixture.Issue(new TokenSpec { Subject = subject });
        var (editor, requester) = (TokenOf("beatriz"), TokenOf("carlos"));
        var id = await DraftAsync("EDI-" + Unique);
        await DoneAsync(id, new Step(HttpMethod.Put, string.Empty, Changes("Otro nombre")), editor);
        await DoneAsync(id, new Step(HttpMethod.Post, "/activation-request"), requester);
        await DoneAsync(id, new Step(HttpMethod.Delete, "/activation-request", new { reason = "Espera" }), requester);
        await DoneAsync(id, new Step(HttpMethod.Post, "/activation-request"), requester);

        (await ReadAsync(id)).GetProperty("activationRequest").GetProperty("editedBy").EnumerateArray().Select(e => e.GetString()).Should().Equal("beatriz");
        foreach (var step in new[] { new Step(HttpMethod.Post, "/activation-request/approve"), new Step(HttpMethod.Post, "/activation-request/reject", new { reason = "No" }) })
        {
            using var refused = await WriteAsync(id, step, editor);
            await ShouldBeProblemAsync(refused, HttpStatusCode.Forbidden, "service.activation.self_approval");
        }

        await DoneAsync(id, new Step(HttpMethod.Post, "/activation-request/approve"), TokenOf("diana"));
        (await ReadAsync(id)).GetProperty("activatedBy").GetString().Should().Be("diana");
    }

    /// <summary>G-790: lo que cuenta es hoy, no el día en que el servicio empezó.</summary>
    [Fact]
    public async Task Un_tratamiento_vencido_no_activa_aunque_valiera_al_empezar()
    {
        RequireApi();
        var id = await DraftAsync("VEN-" + Unique);
        var treatment = (await ReadAsync(id)).GetProperty("usages")[0].GetProperty("taxTreatments")[0].GetProperty("id").GetGuid();
        await DoneAsync(id, new Step(HttpMethod.Post, $"/usages/SALE/tax-treatments/{treatment}/end", new { validTo = "2026-01-31" }));

        var unmet = await RejectedAsync(id, new Step(HttpMethod.Post, "/activation-request"), (HttpStatusCode.Conflict, "service.activation.requirements_unmet"));

        unmet.GetProperty("unmetRequirements").EnumerateArray().Select(r => r.GetString()).Should().Equal("usage_tax_treatment_missing");
    }

    [Fact]
    public async Task Cada_error_llega_con_su_estado_y_lo_que_falta_para_activar_con_su_lista()
    {
        RequireApi();
        var code = "ERR-" + Unique;
        var id = await DraftAsync(code);
        using (var repeated = await SendAsync(new Call(HttpMethod.Post, Root) { Body = Body(code.ToLowerInvariant()) }))
        {
            await ShouldBeProblemAsync(repeated, HttpStatusCode.Conflict, "service.code_not_unique");
        }

        using (var stale = await SendAsync(new Call(HttpMethod.Delete, $"{Root}/{id}") { IfMatch = Quote(1) }))
        {
            await ShouldBeProblemAsync(stale, HttpStatusCode.PreconditionFailed, "precondition.failed");
        }

        using (var blind = await SendAsync(new Call(HttpMethod.Delete, $"{Root}/{id}")))
        {
            await ShouldBeProblemAsync(blind, HttpStatusCode.PreconditionRequired, "precondition.required");
        }

        var unmarked = await RejectedAsync(
            id, new Step(HttpMethod.Put, string.Empty, new { name = "X", categoryCode = "TRANSPORT", unitOfMeasureCode = "DAY" }), (HttpStatusCode.BadRequest, "validation.failed"));
        unmarked.GetProperty("errors").TryGetProperty("isIntegratedLogisticsService", out _).Should().BeTrue();

        await DoneAsync(id, new Step(HttpMethod.Post, "/usages/SALE/block"));
        var unmet = await RejectedAsync(id, new Step(HttpMethod.Post, "/activation-request"), (HttpStatusCode.Conflict, "service.activation.requirements_unmet"));
        unmet.GetProperty("unmetRequirements").EnumerateArray().Select(r => r.GetString()).Should().Equal("no_open_usage");
        unmet.GetProperty("usageKinds").GetArrayLength().Should().Be(0);

        await DoneAsync(id, new Step(HttpMethod.Delete, string.Empty, new { reason = "Repetido" }));
        await RejectedAsync(id, new Step(HttpMethod.Delete, string.Empty), (HttpStatusCode.Conflict, "service.discarded"));
    }

    [Fact]
    public async Task La_lista_pide_un_filtro_pagina_de_las_dos_formas_y_rechaza_lo_ilegible()
    {
        RequireApi();
        await DraftAsync("L1-" + Unique);
        await DraftAsync("L2-" + Unique);

        using (var unfiltered = await SendAsync(new Call(HttpMethod.Get, Root)))
        {
            await ShouldBeProblemAsync(unfiltered, HttpStatusCode.UnprocessableEntity, "validation.filter_required");
            (await JsonOf(unfiltered)).GetProperty("requiredFilters").EnumerateArray().Select(f => f.GetString()).Should().HaveCount(8).And.Contain("usageKind");
        }

        using (var byPage = await SendAsync(new Call(HttpMethod.Get, $"{Root}?search={Unique}&page=1&pageSize=1")))
        {
            byPage.Headers.GetValues("Deprecation").Should().Equal("true");
            var page = await JsonOf(byPage);
            (page.GetProperty("totalCount").GetInt32(), page.GetProperty("totalPages").GetInt32()).Should().Be((2, 2));
        }

        using (var byCursor = await SendAsync(new Call(HttpMethod.Get, $"{Root}?search={Unique}&limit=1&include=taxTreatments")))
        {
            var page = await JsonOf(byCursor);
            page.GetProperty("items")[0].GetProperty("usages")[0].GetProperty("taxTreatments").GetArrayLength().Should().Be(1);
            using var next = await SendAsync(new Call(HttpMethod.Get, $"{Root}?search={Unique}&limit=1&include=taxTreatments&cursor={page.GetProperty("nextCursor").GetString()}"));
            (await JsonOf(next)).GetProperty("items")[0].GetProperty("code").GetString().Should().Be("L2-" + Unique);
        }

        foreach (var query in new[] { "usableOnly=quiza", "usageKind=RENT", "updatedSince=ayer", "include=prices", "search=x&limit=uno", "usableOnly=true&updatedSince=2026-12-31T00:00:00Z" })
        {
            using var invalid = await SendAsync(new Call(HttpMethod.Get, $"{Root}?{query}"));
            await ShouldBeProblemAsync(invalid, HttpStatusCode.BadRequest, "validation.failed");
        }
    }

    [Fact]
    public async Task La_ficha_se_guarda_por_su_ETag_y_otro_tenant_no_la_encuentra()
    {
        RequireApi();
        var id = await DraftAsync("TAG-" + Unique);

        using var cached = await SendAsync(new Call(HttpMethod.Get, $"{Root}/{id}") { IfNoneMatch = Quote(3) });
        cached.StatusCode.Should().Be(HttpStatusCode.NotModified);
        var stranger = Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.TenantB.ToString() });
        foreach (var url in new[] { $"{Root}/{id}", $"{Root}/{id}/history" })
        {
            using var hidden = await SendAsync(new Call(HttpMethod.Get, url) { Token = stranger });
            await ShouldBeProblemAsync(hidden, HttpStatusCode.NotFound, "common.not_found");
        }
    }

    /// <summary>UMS emite una opción para mantener y otra para aprobar (D-116).</summary>
    [Fact]
    public async Task Quien_solo_mantiene_no_aprueba_ni_cambia_lo_publicado()
    {
        RequireApi();
        var id = await DraftAsync("SCP-" + Unique);
        await ActivateAsync(id);
        var maintainer = Fixture.Issue(new TokenSpec { Scopes = [.. TestJwtIssuer.AllScopes.Where(s => s != TestJwtIssuer.ServicesApproveScope)] });

        foreach (var step in new[] { new Step(HttpMethod.Post, "/block"), new Step(HttpMethod.Post, "/usages", Usage("PURCHASE")) })
        {
            using var rejected = await WriteAsync(id, step, maintainer);
            await ShouldBeProblemAsync(rejected, HttpStatusCode.Forbidden, "auth.forbidden");
        }

        await DoneAsync(id, new Step(HttpMethod.Put, string.Empty, Changes("Otro nombre")), maintainer);
        using var added = await WriteAsync(id, new Step(HttpMethod.Post, "/usages", Usage("PURCHASE")));
        added.StatusCode.Should().Be(HttpStatusCode.Created, await added.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Los_catalogos_tributarios_se_leen_por_pais()
    {
        RequireApi();
        foreach (var (url, count) in new[] { ("tax-affectation-types?countryCode=PE", 18), ("detraction-codes?countryCode=PE", 37), ("detraction-codes?countryCode=CL", 0) })
        {
            using var response = await SendAsync(new Call(HttpMethod.Get, "/api/v1/catalogs/" + url));
            (await JsonOf(response)).GetProperty("items").GetArrayLength().Should().Be(count, url);
            using var again = await SendAsync(new Call(HttpMethod.Get, "/api/v1/catalogs/" + url) { IfNoneMatch = response.Headers.ETag!.Tag });
            again.StatusCode.Should().Be(HttpStatusCode.NotModified);
        }

        using var profiles = await SendAsync(new Call(HttpMethod.Get, "/api/v1/catalogs/additional-data-profiles?includeInactive=true"));
        (await JsonOf(profiles)).GetProperty("items").GetArrayLength().Should().Be(4);
        using var invalid = await SendAsync(new Call(HttpMethod.Get, "/api/v1/catalogs/tax-affectation-types?countryCode=Peru"));
        await ShouldBeProblemAsync(invalid, HttpStatusCode.BadRequest, "validation.failed");
    }
}

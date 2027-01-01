using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Referencias externas del socio (X-01 a X-04 de API-MDM-002) y del servicio (S-22 a S-24 de API-MDM-004) por HTTP real y contra SQL Server (D-118).</summary>
[Collection(MdmApiCollection.Name)]
public sealed class ExternalReferenceE2ETest(MdmApiFixture fixture) : PartyLinksTestBase(fixture)
{
    private const string Root = "/api/v1/external-references";
    private const string Systems = "/api/v1/catalogs/external-systems";

    private string ErpCode => "E" + Unique.Replace('-', '_').ToUpperInvariant();

    /// <summary>Un ERP con una instancia activa y un tipo de objeto para cada cosa.</summary>
    private async Task<string> ErpAsync(string suffix = "")
    {
        var code = ErpCode + suffix;
        await CreatedAsyncAny(new Call(HttpMethod.Post, Systems)
        {
            Body = new
            {
                code,
                name = "ERP",
                origin = "GROUP",
                instances = new[] { new { code = "PRD-100", name = "Producción" } },
                objectTypes = new object[]
                {
                    new { code = "COMPANY", name = "Empresa", appliesTo = new[] { "PARTY", "ESTABLISHMENT", "PARTY_ROLE" } },
                    new { code = "SALES_SERVICE", name = "Servicio", appliesTo = new[] { "SERVICE" } },
                },
            },
        });
        return code;
    }

    private async Task CreatedAsyncAny(Call call)
    {
        using var response = await SendAsync(call);
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
    }

    private static Call Link(string system, string key, (string Type, Guid Id) target) => new(HttpMethod.Post, Root)
    {
        Body = new { systemCode = system, systemInstance = "PRD-100", externalObjectType = "COMPANY", externalKey = key, mdmObjectType = target.Type, mdmObjectId = target.Id },
    };

    private async Task<Guid> LinkedAsync(Call call) => (await CreatedAsync(call)).GetProperty("id").GetGuid();

    private async Task<Guid> ServiceAsync(string suffix = "S") => (await CreatedAsync(new Call(HttpMethod.Post, "/api/v1/services")
    {
        Body = new { code = Unique + suffix, name = "Distribución", categoryCode = "TRANSPORT", unitOfMeasureCode = "DAY", validFrom = "2026-01-01", usages = new[] { new { kind = "SALE" } } },
    })).GetProperty("id").GetGuid();

    [Fact]
    public async Task Un_socio_su_sede_y_su_rol_se_vinculan_se_leen_y_se_desvinculan_sin_cambiar_de_version()
    {
        RequireApi();
        var erp = await ErpAsync();
        var partner = await CreatePartnerAsync(Unique + "P", new { roleTypeCode = "CUSTOMER" });
        var site = await AddSiteAsync(partner, "S1");
        var role = Items(await ReadAsync(partner.Url + "/roles"))[0].GetProperty("roleId").GetGuid();
        var version = (await ReadAsync(partner.Url)).GetProperty("version").GetInt64();
        var id = await LinkedAsync(Link(erp, " 1000 ", ("PARTY", partner.Id)));
        await LinkedAsync(Link(erp, "1001", ("ESTABLISHMENT", site)));
        await LinkedAsync(Link(erp, "1002", ("PARTY_ROLE", role)));

        var found = await ReadAsync($"{Root}/{id}");
        (Text(found, "systemCode"), Text(found, "externalKey"), Text(found, "syncStatus"), found.GetProperty("partyId").GetGuid(), found.GetProperty("reconciled").GetBoolean())
            .Should().Be((erp, "1000", "Linked", partner.Id, true));
        found.GetProperty("lastSyncedVersion").ValueKind.Should().Be(JsonValueKind.Null);
        Items(await ReadAsync($"{Root}?partyId={partner.Id}&limit=10")).Select(r => Text(r, "mdmObjectType")).Should().Equal("PARTY", "ESTABLISHMENT", "PARTY_ROLE");
        foreach (var query in new[]
        {
            $"mdmObjectType=ESTABLISHMENT&mdmObjectId={site}", $"systemCode={erp}&externalKey=1002", $"systemCode={erp}&systemInstance=PRD-100&externalObjectType=COMPANY&externalKey=1000",
            $"systemCode={erp}&mdmObjectType=PARTY_ROLE",
        })
        {
            Items(await ReadAsync($"{Root}?{query}&limit=10")).Should().ContainSingle(query);
        }

        (await WrittenAsync(new Call(HttpMethod.Delete, $"{Root}/{id}") { IfMatch = Quote(1), Body = new { reason = "Migrado" } })).Should().Be(2);
        Items(await ReadAsync($"{Root}?partyId={partner.Id}&syncStatus=Unlinked&limit=10")).Should().ContainSingle().Which.GetProperty("id").GetGuid().Should().Be(id);
        Items(await ReadAsync($"{Root}?systemCode={erp}&reconciled=false&limit=10")).Should().BeEmpty();
        await RejectedAsync(new Call(HttpMethod.Delete, $"{Root}/{id}") { IfMatch = Quote(2) }, HttpStatusCode.Conflict, "external_reference.already_unlinked");
        await RejectedAsync(Link(erp, "1000", ("PARTY", partner.Id)), HttpStatusCode.Conflict, "external_reference.key_duplicate");
        (await ReadAsync(partner.Url)).GetProperty("version").GetInt64().Should().Be(version);
    }

    [Fact]
    public async Task Cada_error_responde_lo_que_dice_el_contrato_y_en_su_orden()
    {
        RequireApi();
        var erp = await ErpAsync();
        var partner = await CreatePartnerAsync(Unique + "P");
#pragma warning disable S107 // Cada caso cambia un dato del mismo cuerpo.
        object Body(string? system = null, string? instance = "PRD-100", string type = "COMPANY", object? id = null, string kind = "PARTY") =>
            new { systemCode = system ?? erp, systemInstance = instance, externalObjectType = type, externalKey = "9", mdmObjectType = kind, mdmObjectId = id ?? partner.Id };
#pragma warning restore S107
        Task Refused(object body, string code) => RejectedAsync(new Call(HttpMethod.Post, Root) { Body = body }, HttpStatusCode.UnprocessableEntity, "external_reference." + code);

        await InvalidAsync(new Call(HttpMethod.Post, Root) { Body = Body(system: " ") }, "systemCode", "validation.system_code_required");
        await InvalidAsync(new Call(HttpMethod.Post, Root) { Body = Body(kind: "SERVICE") }, "mdmObjectType", "validation.mdm_object_type_invalid");
        await Refused(Body(system: erp.ToLowerInvariant()), "system_unknown");
        await Refused(Body(instance: null), "instance_required");
        await Refused(Body(instance: "QAS"), "instance_unknown");
        await Refused(Body(type: "NADA"), "object_type_unknown");
        await Refused(Body(type: "SALES_SERVICE", id: Guid.NewGuid()), "object_type_not_applicable");
        await Refused(Body(id: Guid.NewGuid()), "target_not_found");

        var id = await LinkedAsync(Link(erp, "9", ("PARTY", partner.Id)));
        await ActAsync(partner, new Step(HttpMethod.Delete, string.Empty));
        await RejectedAsync(Link(erp, "9", ("PARTY", partner.Id)), HttpStatusCode.Conflict, "external_reference.target_not_active");
        await RejectedAsync(new Call(HttpMethod.Delete, $"{Root}/{id}"), HttpStatusCode.PreconditionRequired, "precondition.required");
        await RejectedAsync(new Call(HttpMethod.Delete, $"{Root}/{id}") { IfMatch = Quote(5) }, HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(new Call(HttpMethod.Delete, $"{Root}/{Guid.NewGuid()}") { IfMatch = Quote(1) }, HttpStatusCode.NotFound, "common.not_found");

        await WrittenAsync(new Call(HttpMethod.Post, $"{Systems}/{erp}/deactivate") { IfMatch = Quote(1) });
        await Refused(Body(), "system_inactive");
        (await ReadAsync($"{Root}/{id}")).GetProperty("reconciled").GetBoolean().Should().BeTrue("casar no exige que el sistema siga activo");
    }

    [Fact]
    public async Task La_lista_pagina_por_cursor_y_por_desplazamiento_y_pide_un_filtro()
    {
        RequireApi();
        var erp = await ErpAsync();
        var partner = await CreatePartnerAsync(Unique + "P");
        foreach (var key in new[] { "1", "2", "3" })
        {
            await LinkedAsync(Link(erp, key, ("PARTY", partner.Id)));
        }

        var first = await ReadAsync($"{Root}?partyId={partner.Id}&limit=2");
        var second = await ReadAsync($"{Root}?partyId={partner.Id}&limit=2&cursor={Uri.EscapeDataString(Text(first, "nextCursor")!)}");
        Items(first).Concat(Items(second)).Select(r => Text(r, "externalKey")).Should().Equal("1", "2", "3");
        using var offset = await SendAsync(new Call(HttpMethod.Get, $"{Root}?partyId={partner.Id}&page=2&pageSize=2"));
        offset.Headers.GetValues("Deprecation").Should().Equal("true");
        (await JsonOf(offset)).GetProperty("totalCount").GetInt32().Should().Be(3);

        var missing = await RejectedAsync(new Call(HttpMethod.Get, Root + "?externalObjectType=COMPANY"), HttpStatusCode.UnprocessableEntity, "validation.filter_required");
        missing.GetProperty("requiredFilters").GetArrayLength().Should().Be(6);
        await InvalidAsync(new Call(HttpMethod.Get, $"{Root}?mdmObjectId={partner.Id}"), "mdmObjectType", "validation.mdm_object_filter_incomplete");
        await InvalidAsync(new Call(HttpMethod.Get, $"{Root}?partyId={partner.Id}&mdmObjectType=SERVICE"), "mdmObjectType", "validation.mdm_object_type_invalid");
        await InvalidAsync(new Call(HttpMethod.Get, Root + "?syncStatus=linked"), "syncStatus", "validation.sync_status_invalid");
        await InvalidAsync(new Call(HttpMethod.Get, Root + "?reconciled=x"), "reconciled", "validation.boolean_invalid");
    }

    [Fact]
    public async Task Un_servicio_tiene_sus_referencias_por_su_ruta_y_no_por_la_de_los_socios()
    {
        RequireApi();
        var erp = await ErpAsync();
        var (service, another) = (await ServiceAsync(), await ServiceAsync("T"));
        string Of(Guid owner) => $"/api/v1/services/{owner}/external-references";
#pragma warning disable S107 // El servicio, la clave y lo que un caso cambia.
        Call Add(Guid owner, string key, string type = "SALES_SERVICE", string? system = null) => new(HttpMethod.Post, Of(owner))
        {
            Body = new { systemCode = system ?? erp, systemInstance = "PRD-100", externalObjectType = type, externalKey = key },
        };
#pragma warning restore S107

        var id = await LinkedAsync(Add(service, "400120"));
        var item = Items(await ReadAsync(Of(service))).Should().ContainSingle().Subject;
        (Text(item, "mdmObjectType"), item.GetProperty("mdmObjectId").GetGuid(), item.TryGetProperty("partyId", out _)).Should().Be(("SERVICE", service, false));
        await RejectedAsync(new Call(HttpMethod.Get, $"{Root}/{id}"), HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Delete, $"{Root}/{id}") { IfMatch = Quote(1) }, HttpStatusCode.NotFound, "common.not_found");
        Items(await ReadAsync($"{Root}?systemCode={erp}&limit=10")).Should().BeEmpty();

        await RejectedAsync(Add(Guid.NewGuid(), "1", system: "NO_EXISTE"), HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(Add(service, "1", type: "COMPANY"), HttpStatusCode.UnprocessableEntity, "external_reference.object_type_not_applicable");
        await RejectedAsync(Add(another, "400120"), HttpStatusCode.Conflict, "external_reference.key_duplicate");
        await RejectedAsync(new Call(HttpMethod.Delete, $"{Of(another)}/{id}") { IfMatch = Quote(1) }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Get, Of(service)) { Token = TokenOfB }, HttpStatusCode.NotFound, "common.not_found");

        (await WrittenAsync(new Call(HttpMethod.Delete, $"{Of(service)}/{id}") { IfMatch = Quote(1) })).Should().Be(2);
        Text(Items(await ReadAsync(Of(service)))[0], "syncStatus").Should().Be("Unlinked");
        await RejectedAsync(new Call(HttpMethod.Delete, $"{Of(service)}/{id}") { IfMatch = Quote(2) }, HttpStatusCode.Conflict, "external_reference.already_unlinked");
        using (var discarded = await SendAsync(new Call(HttpMethod.Delete, $"/api/v1/services/{another}") { IfMatch = Quote((await ReadAsync($"/api/v1/services/{another}")).GetProperty("version").GetInt64()) }))
        {
            discarded.StatusCode.Should().Be(HttpStatusCode.NoContent);
        }

        await RejectedAsync(Add(another, "77"), HttpStatusCode.Conflict, "external_reference.target_not_active");
    }

    [Fact]
    public async Task Otro_tenant_no_la_ve_ni_ve_el_sistema()
    {
        RequireApi();
        var erp = await ErpAsync();
        var partner = await CreatePartnerAsync(Unique + "P");
        var id = await LinkedAsync(Link(erp, "1", ("PARTY", partner.Id)));

        await RejectedAsync(new Call(HttpMethod.Get, $"{Root}/{id}") { Token = TokenOfB }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Delete, $"{Root}/{id}") { IfMatch = Quote(1), Token = TokenOfB }, HttpStatusCode.NotFound, "common.not_found");
        Items(await ReadAsync($"{Root}?partyId={partner.Id}&limit=10", TokenOfB)).Should().BeEmpty();
        await RejectedAsync(Link(erp, "2", ("PARTY", partner.Id)) with { Token = TokenOfB }, HttpStatusCode.UnprocessableEntity, "external_reference.system_unknown");
    }

    [Fact]
    public async Task Varias_altas_de_la_misma_clave_a_la_vez_dejan_una_sola()
    {
        RequireApi();
        var erp = await ErpAsync();
        var partner = await CreatePartnerAsync(Unique + "P");

        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => SendAsync(Link(erp, "1", ("PARTY", partner.Id)))));

        responses.Select(r => r.StatusCode).Order().Should().Equal([HttpStatusCode.Created, .. Enumerable.Repeat(HttpStatusCode.Conflict, 5)]);
        Array.ForEach(responses, r => r.Dispose());
    }
}

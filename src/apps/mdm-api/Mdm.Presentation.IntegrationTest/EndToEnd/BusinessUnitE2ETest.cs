using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Unidades de negocio (C-27 a C-31, C-36 y BU-01 a BU-06 de API-MDM-002, D-114) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class BusinessUnitE2ETest(MdmApiFixture fixture) : PartyLinksTestBase(fixture)
{
    private const string Catalog = "/api/v1/catalogs/business-units";
    private const string Search = "/api/v1/business-unit-assignments";

    private Call Post(object body) => new(HttpMethod.Post, Catalog) { Body = body, Token = InternalToken };

    private Call Put(string code, long version, object body) => new(HttpMethod.Put, $"{Catalog}/{code}") { Body = body, IfMatch = Quote(version), Token = InternalToken };

    private Call Act(string action, long version) => new(HttpMethod.Post, $"{Catalog}/{action}") { IfMatch = Quote(version), Token = InternalToken };

    private string SystemCode(string suffix) => "B" + Unique + suffix;

    private async Task<string> SystemAsync(string suffix, string origin = "GROUP")
    {
        var code = SystemCode(suffix);
        await CreatedAsync(new Call(HttpMethod.Post, "/api/v1/catalogs/external-systems")
        {
            Body = new
            {
                code,
                name = "Sistema " + suffix,
                origin,
                instances = new[] { new { code = "PRD", name = "Producción" } },
                objectTypes = new[] { new { code = "COMPANY", name = "Empresa", appliesTo = new[] { "PARTY" } } },
            },
        });
        return code;
    }

    private async Task<Guid> AssignAsync(Partner company, object body)
    {
        using var response = await WriteAsync(company, new Step(HttpMethod.Post, "/business-units", body));
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var id = (await JsonOf(response)).GetProperty("id").GetGuid();
        response.Headers.Location!.ToString().Should().Be($"{company.Url}/business-units/{id}");
        return id;
    }

    private static Call Write(Partner company, string suffix, object? body) =>
        new(HttpMethod.Post, company.Url + "/business-units" + suffix) { Body = body, IfMatch = Quote(company.Version) };

    [Fact]
    public async Task Una_unidad_nace_activa_se_corrige_y_se_desactiva()
    {
        RequireApi();
        var before = await ReadAsync(Catalog);
        Items(before).Select(u => Text(u, "code")).Should().ContainInOrder("DEPOT", "EMPTY_CONTAINERS", "TRANSPORT");

        (await CreatedAsync(Post(new { code = "customs agency", name = " Agenciamiento ", description = "Despacho aduanero." }))).GetProperty("code").GetString().Should().Be("CUSTOMS_AGENCY");
        (await WrittenAsync(Put("CUSTOMS_AGENCY", 1, new { name = "Aduanas" }))).Should().Be(2);
        (await WrittenAsync(Act("CUSTOMS_AGENCY/deactivate", 2))).Should().Be(3);

        var unit = await ReadAsync(Catalog + "/CUSTOMS_AGENCY");
        (Text(unit, "name"), unit.GetProperty("isActive").GetBoolean(), unit.GetProperty("description").ValueKind).Should().Be(("Aduanas", false, JsonValueKind.Null));
        Items(await ReadAsync(Catalog)).Select(u => Text(u, "code")).Should().NotContain("CUSTOMS_AGENCY");
        Items(await ReadAsync(Catalog + "?includeInactive=true")).Select(u => Text(u, "code")).Should().Contain("CUSTOMS_AGENCY");
        (await WrittenAsync(Act("CUSTOMS_AGENCY/activate", 3))).Should().Be(4);

        using var scope = Fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        var id = (await context.BusinessUnits.SingleAsync(c => c.Code == "CUSTOMS_AGENCY", Ct)).Id;
        (await context.AuditEntries.IgnoreQueryFilters().Where(a => a.OrganizationId == id).OrderBy(a => a.OccurredAt).Select(a => a.Action).ToListAsync(Ct))
            .Should().Equal("business_unit.registered", "business_unit.changed", "business_unit.deactivated", "business_unit.activated");
    }

    [Fact]
    public async Task El_ETag_del_catalogo_cambia_con_cualquier_unidad_y_la_ficha_lleva_el_suyo()
    {
        RequireApi();
        await CreatedAsync(Post(new { code = "TAGGED", name = "Con etiqueta" }));
        using var first = await SendAsync(new Call(HttpMethod.Get, Catalog));
        var tag = Quote(VersionOf(first));

        using var same = await SendAsync(new Call(HttpMethod.Get, Catalog) { IfNoneMatch = tag });
        same.StatusCode.Should().Be(HttpStatusCode.NotModified);
        await WrittenAsync(Act("TAGGED/deactivate", 1));
        using var changed = await SendAsync(new Call(HttpMethod.Get, Catalog) { IfNoneMatch = tag });
        changed.StatusCode.Should().Be(HttpStatusCode.OK);
        using var unit = await SendAsync(new Call(HttpMethod.Get, Catalog + "/TAGGED") { IfNoneMatch = Quote(2) });
        unit.StatusCode.Should().Be(HttpStatusCode.NotModified);
    }

    [Fact]
    public async Task Cada_error_del_catalogo_llega_con_su_estado_y_en_su_orden()
    {
        RequireApi();
        await CreatedAsync(Post(new { code = "WAREHOUSING", name = "Almacenes" }));

        await RejectedAsync(Post(new { code = "warehousing", name = "Otra" }), HttpStatusCode.Conflict, "business_unit.code_duplicate");
        await RejectedAsync(Post(new { code = "1A", name = "Otra" }), HttpStatusCode.UnprocessableEntity, "business_unit.code_invalid");
        await InvalidAsync(Post(new { code = "OTHER_ONE", name = "Otra", description = new string('x', 501) }), "description", "validation.description_too_long");
        await InvalidAsync(Put("WAREHOUSING", 9, new { code = "WAREHOUSING", name = "Otra" }), "code", "validation.field_not_allowed");
        await RejectedAsync(Put("NO_EXISTE", 1, new { name = "Otra" }), HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(Put("WAREHOUSING", 9, new { name = "Otra" }), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(Act("WAREHOUSING/activate", 1), HttpStatusCode.Conflict, "business_unit.already_active");
        await RejectedAsync(new Call(HttpMethod.Put, Catalog + "/WAREHOUSING") { Body = new { name = "Otra" }, Token = InternalToken }, HttpStatusCode.PreconditionRequired, "precondition.required");
        await RejectedAsync(new Call(HttpMethod.Get, Catalog + "/warehousing"), HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Get, Catalog + "?includeInactive=tal-vez"), HttpStatusCode.BadRequest, "validation.failed");
        await RejectedAsync(new Call(HttpMethod.Post, Catalog) { Body = new { code = "TOWING", name = "Remolque" } }, HttpStatusCode.Forbidden, "auth.forbidden");
    }

    [Fact]
    public async Task Una_empresa_asigna_una_unidad_cambia_sus_sistemas_y_la_termina()
    {
        RequireApi();
        var company = await CompanyAsync("E");
        var (erp, wms) = (await SystemAsync("ERP"), await SystemAsync("WMS"));
        var id = await AssignAsync(company, new
        {
            businessUnitCode = "TRANSPORT",
            validFrom = Day(-10),
            observations = "Flota propia",
            systems = new[] { new { systemCode = erp, systemInstanceCode = "PRD", addedOn = Day(-10) } },
        });

        var found = await ReadAsync($"{company.Url}/business-units/{id}");
        (Text(found, "displayStatus"), Text(found, "effectiveness"), found.GetProperty("isEffective").GetBoolean()).Should().Be(("Current", "full", true));
        found.GetProperty("partyVersion").GetInt64().Should().Be(company.Version);
        var system = found.GetProperty("systems")[0];
        (Text(system, "systemCode"), Text(system, "systemInstanceName"), Text(system, "status"), Text(system, "systemOrigin")).Should().Be((erp, "Producción", "InUse", "GROUP"));

        await ActAsync(company, new Step(HttpMethod.Put, "/business-units/" + id, new { observations = "Terceros", systems = new[] { new { systemCode = wms } } }));
        var changed = await ReadAsync($"{company.Url}/business-units/{id}");
        changed.GetProperty("systems").EnumerateArray().Select(s => (Text(s, "systemCode"), Text(s, "status"))).Should().Equal((wms, "InUse"), (erp, "Removed"));

        await ActAsync(company, new Step(HttpMethod.Post, $"/business-units/{id}/end", new { validTo = Day(), reason = "Se vendió" }));
        var ended = Items(await ReadAsync(company.Url + "/business-units?status=history")).Single();
        (Text(ended, "displayStatus"), Text(ended, "validTo"), Text(ended, "endedBy")).Should().Be(("Ended", Day(), "usuario-de-prueba"));
        ended.GetProperty("systems").EnumerateArray().Should().OnlyContain(s => s.GetProperty("status").GetString() == "Removed");
        (await ReadAsync(company.Url)).GetProperty("businessUnits").GetArrayLength().Should().Be(1);
        (await AuditTrailOfAsync(company)).Select(a => a.Action)
            .Should().ContainInOrder("party.business_unit_assigned", "party.business_unit_changed", "party.business_unit_ended");
        await ShouldConflictAsync(company, new Step(HttpMethod.Post, $"/business-units/{id}/end"), "party_business_unit.ended");
    }

    [Fact]
    public async Task Cada_regla_de_la_asignacion_tiene_su_codigo()
    {
        RequireApi();
        var company = await CompanyAsync("E");
        var customer = await CreatePartnerAsync(Unique + "C", new { roleTypeCode = "CUSTOMER", validFrom = Day(-30) });
        var (group, foreign) = (await SystemAsync("G"), await SystemAsync("F", "CUSTOMER"));
        var id = await AssignAsync(company, new { businessUnitCode = "DEPOT", validFrom = Day(-5) });
        object With(params object[] systems) => new { businessUnitCode = "TRANSPORT", systems };
        Task Unprocessable(object body, string code) => RejectedAsync(Write(company, string.Empty, body), HttpStatusCode.UnprocessableEntity, "party_business_unit." + code);

        await Unprocessable(new { businessUnitCode = "NO_EXISTE" }, "business_unit_unknown");
        await Unprocessable(With(new { systemCode = "NO_EXISTE" }), "system_unknown");
        await Unprocessable(With(new { systemCode = foreign }), "system_not_assignable");
        await Unprocessable(With(new { systemCode = group, systemInstanceCode = "QAS" }), "system_instance_unknown");
        await Unprocessable(With(new { systemCode = group }, new { systemCode = group }), "system_duplicate");
        await Unprocessable(With(new { systemCode = group, addedOn = Day(-20) }), "system_date_outside_assignment");
        await Unprocessable(new { businessUnitCode = "TRANSPORT", validFrom = Day(-60) }, "validity_outside_role");
        await RejectedAsync(Write(company, string.Empty, new { businessUnitCode = "DEPOT" }), HttpStatusCode.Conflict, "party_business_unit.overlap");
        await RejectedAsync(Write(customer, string.Empty, new { businessUnitCode = "DEPOT" }), HttpStatusCode.Conflict, "party_business_unit.role_required");
        await InvalidAsync(Write(company, string.Empty, new { }), "businessUnitCode", "validation.business_unit_code_required");
        await InvalidAsync(Write(company, $"/{id}/end", new { validTo = Day(-7) }), "validTo", "validation.valid_to_before_valid_from");

        var change = new Call(HttpMethod.Put, $"{company.Url}/business-units/{id}") { IfMatch = Quote(company.Version) };
        await InvalidAsync(change with { Body = new { businessUnitCode = "DEPOT" } }, "businessUnitCode", "validation.field_not_allowed");
        await InvalidAsync(change with { Body = new { validFrom = Day() } }, "validFrom", "validation.field_not_allowed");
        await RejectedAsync(change with { Body = new { }, IfMatch = null }, HttpStatusCode.PreconditionRequired, "precondition.required");
        await RejectedAsync(change with { Body = new { }, IfMatch = Quote(99) }, HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(change with { Body = new { }, Url = $"{company.Url}/business-units/{Guid.NewGuid()}" }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Get, $"{customer.Url}/business-units/{id}"), HttpStatusCode.NotFound, "common.not_found");
    }

    [Fact]
    public async Task Terminar_el_rol_termina_sus_unidades_y_suspenderlo_las_deja_sin_efecto()
    {
        RequireApi();
        var company = await CompanyAsync("E");
        var id = await AssignAsync(company, new { businessUnitCode = "TRANSPORT", validFrom = Day(-3) });
        var role = Items(await ReadAsync(company.Url + "/roles")).Single().GetProperty("roleId").GetGuid();

        await ActAsync(company, new Step(HttpMethod.Post, $"/roles/{role}/suspend"));
        (await ReadAsync($"{company.Url}/business-units/{id}")).GetProperty("isEffective").GetBoolean().Should().BeFalse();
        Items(await ReadAsync($"{Search}?partyId={company.Id}&effectiveOnly=true")).Should().BeEmpty();
        Items(await ReadAsync($"{Search}?partyId={company.Id}&effectiveOnly=true&asOf={Day(-1)}")).Should().ContainSingle("de otro día solo cuentan los intervalos");
        await ActAsync(company, new Step(HttpMethod.Post, $"/roles/{role}/activate"));
        await ActAsync(company, new Step(HttpMethod.Post, $"/roles/{role}/terminate", new { validTo = Day() }));

        Text(await ReadAsync($"{company.Url}/business-units/{id}"), "displayStatus").Should().Be("Ended");
    }

    [Fact]
    public async Task El_ETag_de_las_asignaciones_es_debil_y_cambia_con_el_catalogo()
    {
        RequireApi();
        await CreatedAsync(Post(new { code = "RENAMED", name = "Antes" }));
        var company = await CompanyAsync("E");
        await AssignAsync(company, new { businessUnitCode = "RENAMED" });
        using var first = await SendAsync(new Call(HttpMethod.Get, company.Url + "/business-units"));
        var tag = first.Headers.ETag!;
        tag.IsWeak.Should().BeTrue();

        using var same = await SendAsync(new Call(HttpMethod.Get, company.Url + "/business-units") { IfNoneMatch = tag.ToString() });
        same.StatusCode.Should().Be(HttpStatusCode.NotModified);
        await WrittenAsync(Put("RENAMED", 1, new { name = "Después" }));
        using var changed = await SendAsync(new Call(HttpMethod.Get, company.Url + "/business-units") { IfNoneMatch = tag.ToString() });
        Text(Items(await JsonOf(changed)).Single(), "businessUnitName").Should().Be("Después");
        using var party = await SendAsync(new Call(HttpMethod.Get, company.Url) { IfNoneMatch = Quote(company.Version) });
        party.StatusCode.Should().Be(HttpStatusCode.OK, "la ficha lleva el nombre de la unidad, que cambia sin su versión");
    }

    [Fact]
    public async Task La_consulta_transversal_y_el_listado_de_socios_filtran_por_unidad_y_por_sistema()
    {
        RequireApi();
        await CreatedAsync(Post(new { code = "U" + Unique, name = "Propia" }));
        var system = await SystemAsync("S");
        var companies = new List<Partner>();
        foreach (var suffix in new[] { "3", "1", "2" })
        {
            var company = await CompanyAsync(suffix);
            await AssignAsync(company, new { businessUnitCode = "U" + Unique, validFrom = Day(-1), systems = suffix == "2" ? [] : new object[] { new { systemCode = system, addedOn = Day(-1) } } });
            companies.Add(company);
        }

        var seen = new List<string?>();
        string? cursor = null;
        do
        {
            var page = await ReadAsync($"{Search}?businessUnitCode=U{Unique}&limit=1" + (cursor is null ? string.Empty : "&cursor=" + Uri.EscapeDataString(cursor)));
            seen.AddRange(Items(page).Select(a => Text(a, "partyCode")));
            cursor = page.GetProperty("nextCursor").GetString();
        }
        while (cursor is not null);

        seen.Should().Equal(Unique + "1", Unique + "2", Unique + "3");
        Items(await ReadAsync($"{Search}?systemCode={system}&status=current")).Should().HaveCount(2);
        Items(await ReadAsync($"{Search}?systemCode={system}&systemInstanceCode=PRD")).Should().BeEmpty();
        Items(await ReadAsync($"{Search}?systemCode={system}&asOf={Day(-2)}")).Should().BeEmpty("ese día aún no lo usaban");
        foreach (var (status, expected) in new[] { ("all", 3), ("scheduled", 0), ("expired", 0), ("ended", 0), ("history", 0) })
        {
            Items(await ReadAsync($"{Search}?businessUnitCode=U{Unique}&status={status}")).Should().HaveCount(expected, status);
        }

        Items(await ReadAsync($"/api/v1/parties?businessUnitCode=U{Unique}&limit=50")).Should().HaveCount(3);
        await ActAsync(companies[0], new Step(HttpMethod.Post, "/suspend"));
        Items(await ReadAsync($"/api/v1/parties?businessUnitCode=U{Unique}&limit=50")).Should().HaveCount(2, "una empresa suspendida no la opera hoy");
        Items(await ReadAsync($"{Search}?businessUnitCode=U{Unique}", TokenOfB)).Should().BeEmpty("son de otro tenant");
    }

    [Fact]
    public async Task La_consulta_transversal_rechaza_lo_que_no_acota_o_no_se_lee()
    {
        RequireApi();
        Call Get(string query) => new(HttpMethod.Get, Search + query);

        var missing = await RejectedAsync(Get("?effectiveOnly=true"), HttpStatusCode.UnprocessableEntity, "validation.filter_required");
        missing.GetProperty("requiredFilters").EnumerateArray().Select(f => f.GetString()).Should().Equal("partyId", "businessUnitCode", "systemCode");
        (await RejectedAsync(Get("?businessUnitCode=DEPOT&limit=500"), HttpStatusCode.UnprocessableEntity, "validation.limit_out_of_range")).GetProperty("maxLimit").GetInt32().Should().Be(200);
        await InvalidAsync(Get("?partyId=abc"), "partyId", "validation.id_required");
        await InvalidAsync(Get("?businessUnitCode=DEPOT&effectiveOnly=quizas"), "effectiveOnly", "validation.boolean_invalid");
        await InvalidAsync(Get("?businessUnitCode=DEPOT&systemInstanceCode=PRD"), "systemInstanceCode", "validation.filter_combination_invalid");
        await InvalidAsync(Get("?businessUnitCode=DEPOT&cursor=x"), "cursor", "validation.cursor_invalid");
        await InvalidAsync(Get("?businessUnitCode=DEPOT&status=otro"), "status", "validation.status_invalid");
    }
}

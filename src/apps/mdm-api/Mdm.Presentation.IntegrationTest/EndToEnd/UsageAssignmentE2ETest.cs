using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Con qué empresas y unidades de negocio se usa un servicio (S-25 a S-28 de API-MDM-004, D-120) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class UsageAssignmentE2ETest(MdmApiFixture fixture) : PartyLinksTestBase(fixture)
{
    private const string Services = "/api/v1/services";
    private const string Search = "/api/v1/service-usage-assignments";

    private sealed record Seeded(Partner Company, string Service)
    {
        public string Assignments => Service + "/usages/SALE/assignments";
    }

    /// <summary>Una empresa que opera «DEPOT» desde hace diez días y un servicio de venta en borrador, en la versión 3.</summary>
    private async Task<Seeded> SeedAsync(string suffix)
    {
        var company = await CompanyAsync(suffix);
        using (var assigned = await WriteAsync(company, new Step(HttpMethod.Post, "/business-units", new { businessUnitCode = "DEPOT", validFrom = Day(-10) })))
        {
            assigned.StatusCode.Should().Be(HttpStatusCode.Created, await assigned.Content.ReadAsStringAsync(Ct));
        }

        var service = await CreatedAsync(new Call(HttpMethod.Post, Services)
        {
            Body = new
            {
                code = Unique + suffix,
                name = "Distribución",
                categoryCode = "TRANSPORT",
                unitOfMeasureCode = "DAY",
                validFrom = "2026-01-01",
                usages = new[] { new { kind = "SALE", taxTreatments = new[] { new { countryCode = "PE", taxAffectationTypeCode = "PE-10", validFrom = "2026-01-01" } } } },
            },
        });
        return new Seeded(company, $"{Services}/{service.GetProperty("id").GetGuid()}");
    }

    private static Call Add(Seeded seeded, long version, object? body = null) => new(HttpMethod.Post, seeded.Assignments)
    {
        Body = body ?? new { partyId = seeded.Company.Id, businessUnitCode = "DEPOT" },
        IfMatch = Quote(version),
    };

    private static Call End(Seeded seeded, Guid id, (long Version, object? Body) with) =>
        new(HttpMethod.Post, $"{seeded.Assignments}/{id}/end") { Body = with.Body, IfMatch = Quote(with.Version) };

    [Fact]
    public async Task Un_uso_se_asocia_se_consulta_desde_la_empresa_y_se_termina()
    {
        RequireApi();
        var seeded = await SeedAsync("U");
        var created = await CreatedAsync(Add(seeded, 3, new { partyId = seeded.Company.Id, businessUnitCode = "DEPOT", validFrom = Day(-1), validTo = (string?)null }));
        created.GetProperty("version").GetInt64().Should().Be(4);
        var id = created.GetProperty("id").GetGuid();

        var found = Items(await ReadAsync(seeded.Assignments)).Single();
        (Text(found, "status"), Text(found, "displayStatus"), found.GetProperty("isCurrent").GetBoolean(), found.GetProperty("isEffective").GetBoolean())
            .Should().Be(("Active", "Current", true, true));
        (found.GetProperty("serviceVersion").GetInt64(), Text(found, "partyCode"), found.GetProperty("endedAt").ValueKind).Should().Be((4, Unique + "U", JsonValueKind.Null));
        Items(await ReadAsync($"{seeded.Assignments}?asOf={Day(-2)}")).Single().GetProperty("displayStatus").GetString().Should().Be("Scheduled");
        Items(await ReadAsync(seeded.Assignments + "?status=ended")).Should().BeEmpty();

        var page = await ReadAsync($"{Search}?partyId={seeded.Company.Id}&usageKind=SALE&limit=1");
        (Text(Items(page).Single(), "serviceCode"), Text(Items(page).Single(), "serviceStatus"), page.GetProperty("hasMore").GetBoolean()).Should().Be((Unique + "U", "Draft", false));

        (await WrittenAsync(End(seeded, id, (4, new { validTo = Day(), reason = "Se vendió" })))).Should().Be(5);
        var ended = Items(await ReadAsync($"{Search}?partyId={seeded.Company.Id}&businessUnitCode=DEPOT&status=history")).Single();
        (Text(ended, "status"), Text(ended, "validTo"), Text(ended, "endReason"), ended.GetProperty("isCurrent").GetBoolean()).Should().Be(("Ended", Day(), "Se vendió", false));
        Items(await ReadAsync(seeded.Service + "/history?limit=2")).Select(h => Text(h, "eventType")).Should().Equal("ServiceUsageAssignmentEnded", "ServiceUsageAssigned");

        using var scope = Fixture.Factory.Services.CreateScope();
        var service = Guid.Parse(seeded.Service[(Services.Length + 1)..]);
        (await scope.ServiceProvider.GetRequiredService<MdmDbContext>().AuditEntries.IgnoreQueryFilters().Where(a => a.OrganizationId == service)
            .OrderBy(a => a.OccurredAt).Select(a => new { a.Action, a.Reason }).ToListAsync(Ct)).Skip(1)
            .Should().BeEquivalentTo([new { Action = "service.usage_assigned", Reason = (string?)null }, new { Action = "service.usage_assignment_ended", Reason = (string?)"Se vendió" }]);
    }

    [Fact]
    public async Task Sin_cuerpo_termina_hoy_y_una_que_no_empezo_queda_anulada()
    {
        RequireApi();
        var seeded = await SeedAsync("H");
        var today = (await CreatedAsync(Add(seeded, 3, new { partyId = seeded.Company.Id, businessUnitCode = "DEPOT", validTo = Day() }))).GetProperty("id").GetGuid();
        var future = (await CreatedAsync(Add(seeded, 4, new { partyId = seeded.Company.Id, businessUnitCode = "DEPOT", validFrom = Day(5) }))).GetProperty("id").GetGuid();

        await WrittenAsync(End(seeded, today, (5, null)));
        await WrittenAsync(End(seeded, future, (6, null)));

        Items(await ReadAsync(seeded.Assignments)).Select(a => (Text(a, "validFrom"), Text(a, "validTo"))).Should().Equal((Day(), Day()), (Day(5), Day(4)));
        await RejectedAsync(End(seeded, future, (7, null)), HttpStatusCode.Conflict, "service.usage_assignment.already_ended");
    }

    [Fact]
    public async Task Cada_error_al_asociar_llega_con_su_estado_y_en_su_orden()
    {
        RequireApi();
        var seeded = await SeedAsync("X");
        var company = seeded.Company.Id;
        object Body(object party, string unit, string? from = null) => new { partyId = party, businessUnitCode = unit, validFrom = from };

        await RejectedAsync(Add(seeded, 3) with { IfMatch = null }, HttpStatusCode.PreconditionRequired, "precondition.required");
        await InvalidAsync(Add(seeded, 9, new { businessUnitCode = "DEPOT" }), "partyId", "validation.party_id_required");
        await InvalidAsync(Add(seeded, 9, new { partyId = company }), "businessUnitCode", "validation.business_unit_code_required");
        await InvalidAsync(Add(seeded, 9, new { partyId = company, businessUnitCode = "DEPOT", validFrom = Day(2), validTo = Day(1) }), "validTo", "validation.valid_to_before_valid_from");
        await InvalidAsync(Add(seeded, 9, new { partyId = company, businessUnitCode = "DEPOT", establishmentIds = new[] { company } }), "establishmentIds", "validation.field_not_allowed");
        await RejectedAsync(Add(seeded, 9) with { Url = seeded.Service + "/usages/PURCHASE/assignments" }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(Add(seeded, 9, Body(Guid.NewGuid(), "DEPOT")), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(Add(seeded, 3, Body(Guid.NewGuid(), "NO_EXISTE")), HttpStatusCode.UnprocessableEntity, "service.usage_assignment.party_unknown");
        await RejectedAsync(Add(seeded, 3, Body(company, "NO_EXISTE")), HttpStatusCode.UnprocessableEntity, "service.usage_assignment.business_unit_unknown");
        await RejectedAsync(Add(seeded, 3, Body(company, "TRANSPORT")), HttpStatusCode.UnprocessableEntity, "service.usage_assignment.business_unit_not_assigned");
        await RejectedAsync(Add(seeded, 3, Body(company, "DEPOT", Day(-11))), HttpStatusCode.UnprocessableEntity, "service.usage_assignment.business_unit_not_assigned");
        var id = (await CreatedAsync(Add(seeded, 3))).GetProperty("id").GetGuid();
        await RejectedAsync(Add(seeded, 4), HttpStatusCode.Conflict, "service.usage_assignment.overlap");

        await InvalidAsync(End(seeded, id, (9, new { validTo = Day(-2) })), "validTo", "validation.valid_to_before_valid_from");
        await RejectedAsync(End(seeded, id, (9, null)), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(End(seeded, Guid.NewGuid(), (4, null)), HttpStatusCode.NotFound, "common.not_found");
    }

    [Fact]
    public async Task Una_unidad_desactivada_no_se_asocia_y_la_que_ya_lo_estaba_sigue()
    {
        RequireApi();
        var seeded = await SeedAsync("I");
        const string Catalog = "/api/v1/catalogs/business-units";
        await CreatedAsync(new Call(HttpMethod.Post, Catalog) { Body = new { code = "RETIRED_UNIT", name = "Retirada" }, Token = InternalToken });
        using (var assigned = await WriteAsync(seeded.Company, new Step(HttpMethod.Post, "/business-units", new { businessUnitCode = "RETIRED_UNIT", validFrom = Day(-1) })))
        {
            assigned.StatusCode.Should().Be(HttpStatusCode.Created);
        }

        await WrittenAsync(new Call(HttpMethod.Post, Catalog + "/RETIRED_UNIT/deactivate") { IfMatch = Quote(1), Token = InternalToken });

        await RejectedAsync(
            Add(seeded, 3, new { partyId = seeded.Company.Id, businessUnitCode = "RETIRED_UNIT" }), HttpStatusCode.Conflict, "service.usage_assignment.business_unit_inactive");
    }

    /// <summary>D-119 con D-120: desactivar el código de un servicio impide elegirlo otra vez, no asociarlo ni terminar lo asociado.</summary>
    [Fact]
    public async Task Con_el_codigo_tributario_desactivado_se_asocia_y_se_termina_pero_no_se_elige_de_nuevo()
    {
        RequireApi();
        const string Code = "EC-78";
        const string Affectations = "/api/v1/catalogs/tax-affectation-types";
        var seeded = await SeedAsync("D");
        object Treatment(string from, string? to = null) => new { countryCode = "EC", taxAffectationTypeCode = Code, validFrom = from, validTo = to };
        Call Treat(long version, object body) => new(HttpMethod.Post, seeded.Service + "/usages/SALE/tax-treatments") { Body = body, IfMatch = Quote(version) };
        await CreatedAsync(new Call(HttpMethod.Post, Affectations) { Body = new { code = Code, countryCode = "EC", officialCode = "78", name = "Afecto", active = true }, Token = InternalToken });
        await CreatedAsync(Treat(3, Treatment("2026-01-01", "2026-06-30")));
        await WrittenAsync(new Call(HttpMethod.Post, $"{Affectations}/EC/{Code}/deactivate") { IfMatch = Quote(1), Token = InternalToken });

        await RejectedAsync(Treat(4, Treatment("2026-07-01")), HttpStatusCode.Conflict, "service.tax_treatment.affectation_inactive");
        var id = (await CreatedAsync(Add(seeded, 4))).GetProperty("id").GetGuid();
        await RejectedAsync(Treat(5, Treatment("2026-07-01")), HttpStatusCode.Conflict, "service.tax_treatment.affectation_inactive");
        (await WrittenAsync(End(seeded, id, (5, null)))).Should().Be(6);

        // El evento del último cambio lleva lo de las dos: el tratamiento que se conserva y la asociación terminada.
        using var scope = Fixture.Factory.Services.CreateScope();
        var key = seeded.Service[(Services.Length + 1)..];
        var payload = await scope.ServiceProvider.GetRequiredService<MdmDbContext>().OutboxMessages.IgnoreQueryFilters()
            .Where(m => m.Key == key).OrderByDescending(m => m.Position).Select(m => m.Payload).FirstAsync(Ct);
        var usage = JsonDocument.Parse(payload!).RootElement.GetProperty("usages")[0];
        usage.GetProperty("taxTreatments").EnumerateArray().Select(t => Text(t, "taxAffectationTypeCode")).Should().BeEquivalentTo(Code, "PE-10");
        usage.GetProperty("assignments").EnumerateArray().Select(a => Text(a, "status")).Should().Equal("Ended");
    }

    /// <summary>D-133: con ver y aprobar servicios, sin ver organizaciones, se eligen el sistema, la unidad y la empresa; nada más de ellas.</summary>
    [Fact]
    public async Task Quien_solo_ve_servicios_lee_lo_que_puede_asociar_y_nada_mas()
    {
        RequireApi();
        const string Companies = "/api/v1/business-unit-assignments?businessUnitCode=DEPOT";
        const string Systems = "/api/v1/catalogs/external-systems";
        const string Units = "/api/v1/catalogs/business-units";
        string TokenFor(Guid tenant) => Fixture.Issue(new TokenSpec
        {
            TenantClaim = tenant.ToString(), Subject = "solo-servicios", Scopes = [TestJwtIssuer.ServicesReadScope, TestJwtIssuer.ServicesApproveScope],
        });
        var (token, tokenOfB) = (TokenFor(TestJwtIssuer.TenantA), TokenFor(TestJwtIssuer.TenantB));
        var seeded = await SeedAsync("L");
        var system = "L" + Unique;
        await CreatedAsync(new Call(HttpMethod.Post, Systems)
        {
            Body = new { code = system, name = "Sistema", origin = "GROUP", objectTypes = new[] { new { code = "SERVICE", name = "Servicio", appliesTo = new[] { "SERVICE" } } } },
        });
        async Task OperateAsync(object body)
        {
            using var assigned = await WriteAsync(seeded.Company, new Step(HttpMethod.Post, "/business-units", body));
            assigned.StatusCode.Should().Be(HttpStatusCode.Created, await assigned.Content.ReadAsStringAsync(Ct));
        }

        var mine = $"{Companies}&partyId={seeded.Company.Id}";

        Items(await ReadAsync(Systems, token)).Select(s => Text(s, "code")).Should().Contain(system);
        Items(await ReadAsync(Units, token)).Select(u => Text(u, "code")).Should().Contain("DEPOT");
        var company = Items(await ReadAsync(mine, token)).Single();
        company.EnumerateObject().Select(p => p.Name).Should().BeEquivalentTo("id", "partyId", "partyCode", "partyLegalName", "businessUnitCode", "validFrom", "validTo");
        (Text(company, "partyCode"), Text(company, "validFrom")).Should().Be((Unique + "L", Day(-10)));
        Items(await ReadAsync(mine)).Single().TryGetProperty("systems", out _).Should().BeTrue("quien ve organizaciones la recibe entera");

        // La vencida no se puede asociar y no sale; la programada, sí.
        await OperateAsync(new { businessUnitCode = "TRANSPORT", validFrom = Day(-9), validTo = Day(-1) });
        await OperateAsync(new { businessUnitCode = "EMPTY_CONTAINERS", validFrom = Day(5) });
        var byCompany = $"/api/v1/business-unit-assignments?partyId={seeded.Company.Id}";
        Items(await ReadAsync(byCompany, token)).Select(a => Text(a, "businessUnitCode")).Should().Equal("DEPOT", "EMPTY_CONTAINERS");
        Items(await ReadAsync(byCompany)).Should().HaveCount(3);

        // Otro tenant no ve ni el sistema ni la empresa.
        Items(await ReadAsync(Systems, tokenOfB)).Select(s => Text(s, "code")).Should().NotContain(system);
        Items(await ReadAsync(mine, tokenOfB)).Should().BeEmpty();

        // Ni las fichas, ni buscar por sistema o solo las efectivas, ni escribir.
        foreach (var call in new[]
        {
            new Call(HttpMethod.Get, "/api/v1/parties"), new Call(HttpMethod.Get, seeded.Company.Url), new Call(HttpMethod.Get, seeded.Company.Url + "/business-units"),
            new Call(HttpMethod.Get, $"{Companies}&systemCode={system}"), new Call(HttpMethod.Get, $"{Companies}&effectiveOnly=true&asOf={Day(-1)}"),
            new Call(HttpMethod.Get, $"{Systems}/{system}"), new Call(HttpMethod.Get, Units + "/DEPOT"),
            new Call(HttpMethod.Post, Systems) { Body = new { code = "X" } }, new Call(HttpMethod.Put, $"{Systems}/{system}") { Body = new { name = "X" }, IfMatch = Quote(1) },
            new Call(HttpMethod.Post, $"{Systems}/{system}/deactivate") { IfMatch = Quote(1) },
            new Call(HttpMethod.Post, Units) { Body = new { code = "X" } }, new Call(HttpMethod.Put, Units + "/DEPOT") { Body = new { name = "X" }, IfMatch = Quote(1) },
            new Call(HttpMethod.Post, seeded.Company.Url + "/business-units") { Body = new { businessUnitCode = "TRANSPORT" }, IfMatch = Quote(1) },
        })
        {
            await RejectedAsync(call with { Token = token }, HttpStatusCode.Forbidden, "auth.forbidden");
        }

        // Con lo que leyó asocia la empresa.
        var body = new { partyId = company.GetProperty("partyId").GetGuid(), businessUnitCode = Text(company, "businessUnitCode") };
        await CreatedAsync(Add(seeded, 3, body) with { Token = token });

        // Una empresa suspendida deja de ofrecerse aquí; quien ve organizaciones la sigue viendo.
        await ActAsync(seeded.Company, new Step(HttpMethod.Post, "/suspend"));
        Items(await ReadAsync(mine, token)).Should().BeEmpty();
        Items(await ReadAsync(mine)).Should().ContainSingle();
    }

    [Fact]
    public async Task Las_lecturas_rechazan_lo_ilegible_y_otro_tenant_no_ve_nada()
    {
        RequireApi();
        var seeded = await SeedAsync("T");
        await CreatedAsync(Add(seeded, 3));
        Call Get(string url, string? token = null) => new(HttpMethod.Get, url) { Token = token };

        var missing = await RejectedAsync(Get(Search + "?usageKind=SALE"), HttpStatusCode.UnprocessableEntity, "validation.filter_required");
        missing.GetProperty("requiredFilters").EnumerateArray().Select(f => f.GetString()).Should().Equal("partyId", "businessUnitCode");
        await RejectedAsync(Get(Search + "?businessUnitCode=DEPOT&limit=0"), HttpStatusCode.UnprocessableEntity, "validation.limit_out_of_range");
        await InvalidAsync(Get(Search + "?partyId=x"), "partyId", "validation.id_required");
        await InvalidAsync(Get(Search + "?businessUnitCode=DEPOT&usageKind=RENT"), "usageKind", "validation.usage_kind_invalid");
        await InvalidAsync(Get(Search + "?businessUnitCode=DEPOT&cursor=x"), "cursor", "validation.cursor_invalid");
        await InvalidAsync(Get(seeded.Assignments + "?asOf=ayer"), "asOf", "validation.date_invalid");
        await InvalidAsync(Get(seeded.Assignments + "?status=otro"), "status", "validation.status_invalid");

        await RejectedAsync(Get(seeded.Assignments, TokenOfB), HttpStatusCode.NotFound, "common.not_found");
        Items(await ReadAsync($"{Search}?partyId={seeded.Company.Id}", TokenOfB)).Should().BeEmpty();
        await RejectedAsync(Add(seeded, 4) with { Token = TokenOfB }, HttpStatusCode.NotFound, "common.not_found");
    }
}

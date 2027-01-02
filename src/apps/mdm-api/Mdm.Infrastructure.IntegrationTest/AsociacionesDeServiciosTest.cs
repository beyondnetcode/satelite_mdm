using System.Text.Json;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Services.Abstractions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Con qué empresas y unidades se usa un servicio (D-120) contra SQL Server real. La empresa opera «DEPOT» desde el 15 de junio de 2026.</summary>
[Collection(MsSqlCollection.Name)]
public sealed class AsociacionesDeServiciosTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateOnly Assigned = new(2026, 6, 15);
    private static readonly DateOnly Today = new(2026, 12, 30);

    private readonly Guid _tenant = MsSqlContainerFixture.DefaultTenant;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static AssignmentDay On(DateOnly day) => new(day, Today, false);

    /// <summary>Un servicio de venta y de compra, en borrador.</summary>
    internal static async Task<Guid> ServiceAsync(MsSqlContainerFixture fixture, Guid tenant, string code)
    {
        await using var context = fixture.CreateContext(tenant);
        var service = await ServiciosTest.DraftAsync(context, code);
        var repository = new ServiceRepository(context);
        service.AddUsage(new NewUsage(UsageKind.PURCHASE, null, []), await OperationAsync(repository)).IsSuccess.Should().BeTrue();
        await repository.AddAsync(service, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        return service.ServiceId;
    }

    private static async Task<ServiceOperation> OperationAsync(ServiceRepository repository) =>
        new(ActorId.Create("bruno"), Today, await repository.GetCatalogsAsync(Ct)) { Now = DateTimeOffset.UtcNow, CanApprove = true };

    /// <summary>Asocia como lo hace el caso de uso: con lo que dice Socios ese día.</summary>
#pragma warning disable S107 // La base, el tenant, qué uso y con qué empresa y vigencia.
    internal static async Task<Result<Guid>> AssignAsync(MsSqlContainerFixture fixture, Guid tenant, (Guid Service, UsageKind Kind) usage, NewUsageAssignment data)
#pragma warning restore S107
    {
        await using var context = fixture.CreateContext(tenant);
        var repository = new ServiceRepository(context);
        var service = (await repository.GetAsync(usage.Service, Ct))!;
        var operation = await OperationAsync(repository) with { CompanyUnit = await repository.GetCompanyUnitAsync(data.Target, (data.Validity.From, Today), Ct) };
        var added = service.AddAssignment(usage.Kind, data, operation);
        if (added.IsSuccess)
        {
            await repository.UpdateAsync(service, Ct);
            await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        }

        return added;
    }

    internal static NewUsageAssignment Depot(Guid company, DateOnly? from = null, DateOnly? to = null) => new(new CompanyUnit(company, "DEPOT"), new Validity(from ?? Assigned, to));

    private async Task WriteAsync(Guid id, string actor, Func<Service, ServiceOperation, Result> change)
    {
        await using var context = Fixture.CreateContext(_tenant);
        var repository = new ServiceRepository(context);
        var service = (await repository.GetAsync(id, Ct))!;
        var result = change(service, await OperationAsync(repository) with { Actor = ActorId.Create(actor) });
        result.IsSuccess.Should().BeTrue(result.IsFailure ? result.Error : string.Empty);
        await repository.UpdateAsync(service, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }

    /// <summary>Asociar y terminar no es editar (D-129): quien aprueba puede hacerlo, también con la activación ya pedida, y decidirla después.</summary>
    [Fact]
    public async Task Quien_asocia_una_empresa_en_el_borrador_puede_aprobarlo()
    {
        RequireSqlServer();
        var company = (await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "E" + Unique)).Company;
        Guid service;
        await using (var context = Fixture.CreateContext(_tenant))
        {
            var draft = await ServiciosTest.DraftAsync(context, "E" + Unique);
            await new ServiceRepository(context).AddAsync(draft, Ct);
            await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
            service = draft.ServiceId;
        }

        var id = (await AssignAsync(Fixture, _tenant, (service, UsageKind.SALE), Depot(company))).Value;
        await WriteAsync(service, "ana", (s, o) => s.RequestActivation(null, o));
        await WriteAsync(service, "bruno", (s, o) => s.EndAssignment(new AssignmentRef(UsageKind.SALE, id), new AssignmentEnd(Today, null), o));

        await using (var context = Fixture.CreateContext(_tenant))
        {
            (await new ServiceReadStore(context).GetAsync(service, Today, Ct))!.ActivationRequest!.EditedBy.Should().BeEmpty();
        }

        await WriteAsync(service, "bruno", (s, o) => s.ApproveActivation(null, o));
    }

    [Fact]
    public async Task Se_guarda_se_lee_igual_y_terminarla_la_conserva()
    {
        RequireSqlServer();
        var company = (await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "A" + Unique)).Company;
        var service = await ServiceAsync(Fixture, _tenant, "A" + Unique);
        var id = (await AssignAsync(Fixture, _tenant, (service, UsageKind.SALE), Depot(company))).Value;
        await using var context = Fixture.CreateContext(_tenant);
        var store = new UsageAssignmentReadStore(context);

        var read = (await store.ListAsync((service, UsageKind.SALE), On(Today), Ct))!.Single();
        read.Should().BeEquivalentTo(new
        {
            Id = id, ServiceId = service, ServiceVersion = 5L, UsageKind = "SALE", PartyId = company, PartyCode = "A" + Unique, BusinessUnitCode = "DEPOT", Status = "Active",
            DisplayStatus = "Current", ValidFrom = Assigned, ValidTo = (DateOnly?)null, AsOf = Today, IsCurrent = true, IsEffective = true, EndedAt = (DateTimeOffset?)null, CreatedBy = "bruno",
        });
        (await store.ListAsync((service, UsageKind.PURCHASE), On(Today), Ct)).Should().BeEmpty();
        (await store.ListAsync((Guid.NewGuid(), UsageKind.SALE), On(Today), Ct)).Should().BeNull();

        var repository = new ServiceRepository(context);
        var loaded = (await repository.GetAsync(service, Ct))!;
        loaded.EndAssignment(new AssignmentRef(UsageKind.SALE, id), new AssignmentEnd(Today, "Se vendió"), await OperationAsync(repository)).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(loaded, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);

        var ended = (await store.ListAsync((service, UsageKind.SALE), On(Today), Ct))!.Single();
        (ended.Status, ended.DisplayStatus, ended.ValidTo, ended.IsCurrent, ended.EndedBy, ended.EndReason).Should().Be(("Ended", "Ended", Today, false, "bruno", "Se vendió"));
        (await new ServiceReadStore(context).ListHistoryAsync(service, (long.MaxValue, 2), Ct))!.Select(h => h.EventType)
            .Should().Equal(ServiceEventTypes.AssignmentEnded, ServiceEventTypes.AssignmentAdded);
    }

    [Fact]
    public async Task Cada_cambio_deja_el_estado_completo_del_servicio_en_el_outbox()
    {
        RequireSqlServer();
        var company = (await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "E" + Unique)).Company;
        var service = await ServiceAsync(Fixture, _tenant, "E" + Unique);
        var id = (await AssignAsync(Fixture, _tenant, (service, UsageKind.SALE), Depot(company))).Value;
        await using var context = Fixture.CreateContext(_tenant);

        var messages = await context.OutboxMessages.IgnoreQueryFilters().AsNoTracking().Where(m => m.Key == service.ToString()).OrderBy(m => m.Position).ToListAsync(Ct);
        messages.Should().OnlyContain(m => m.Type == StateEvents.ServiceStateType && m.Stream == OutboxStreams.Service && m.TenantId == _tenant);
        var states = messages.ConvertAll(m => JsonDocument.Parse(m.Payload!).RootElement);
        states.Select(s => s.GetProperty("usages").GetArrayLength()).Should().Equal(2, 2);
        var (first, last) = (states[0], states[^1]);
        (last.GetProperty("sequence").GetInt64() > first.GetProperty("sequence").GetInt64()).Should().BeTrue();
        var usages = last.GetProperty("usages").EnumerateArray().ToList();
        usages.ConvertAll(u => u.GetProperty("mdmReferenceId").GetGuid())
            .Should().Equal(first.GetProperty("usages").EnumerateArray().Select(u => u.GetProperty("mdmReferenceId").GetGuid()), "el uso conserva su identificador");
        var assignment = usages.Single(u => u.GetProperty("kind").GetString() == "SALE").GetProperty("assignments").EnumerateArray().Single();
        (assignment.GetProperty("mdmReferenceId").GetGuid(), assignment.GetProperty("partyMdmReferenceId").GetGuid(), assignment.GetProperty("partyCode").GetString())
            .Should().Be((id, company, "E" + Unique));

        // Guardado sin sus partes, su estado saldría incompleto: se para.
        var row = await context.Services.SingleAsync(s => s.Id == service, Ct);
        row.Version++;
        var partial = () => context.SaveChangesAsync(Ct);
        await partial.Should().ThrowAsync<InvalidOperationException>();
    }

    [Fact]
    public async Task Solo_se_asocia_a_una_empresa_que_opera_la_unidad_ese_dia_y_deja_de_contar_con_ella()
    {
        RequireSqlServer();
        var company = (await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "B" + Unique)).Company;
        var service = await ServiceAsync(Fixture, _tenant, "B" + Unique);
        async Task<string?> ErrorAsync(NewUsageAssignment data, Guid? tenant = null)
        {
            var result = await AssignAsync(Fixture, _tenant, (tenant ?? service, UsageKind.SALE), data);
            return result.IsFailure ? result.Error : null;
        }

        (await ErrorAsync(Depot(Guid.NewGuid()))).Should().Be(ServiceErrors.AssignmentPartyUnknown);
        (await ErrorAsync(Depot(company) with { Target = new CompanyUnit(company, "NO_EXISTE") })).Should().Be(ServiceErrors.AssignmentUnitUnknown);
        (await ErrorAsync(Depot(company) with { Target = new CompanyUnit(company, "TRANSPORT") })).Should().Be(ServiceErrors.AssignmentUnitNotAssigned);
        (await ErrorAsync(Depot(company, Assigned.AddDays(-1)))).Should().Be(ServiceErrors.AssignmentUnitNotAssigned);
        (await ErrorAsync(Depot(company))).Should().BeNull();

        await using var context = Fixture.CreateContext(_tenant);
        var store = new UsageAssignmentReadStore(context);
        await context.Parties.Where(p => p.Id == company).ExecuteUpdateAsync(s => s.SetProperty(p => p.StatusId, (byte)PartyStatus.Suspended.Id), Ct);
        (await store.ListAsync((service, UsageKind.SALE), On(Today), Ct))!.Single().Should().Match<Application.Services.DTOs.UsageAssignmentDto>(a => a.IsCurrent && !a.IsEffective);
        (await store.ListAsync((service, UsageKind.SALE), On(Today.AddDays(-1)), Ct))!.Single().IsEffective.Should().BeTrue("de otro día no se sabe el estado de la empresa");
        (await ErrorAsync(Depot(company, Today) with { Validity = new Validity(Today, null) })).Should().Be(ServiceErrors.AssignmentUnitNotAssigned, "suspendida, hoy no la opera");
    }

    [Fact]
    public async Task La_consulta_transversal_recorre_los_servicios_en_orden_sin_repetir_ni_ver_los_de_otro_tenant()
    {
        RequireSqlServer();
        var company = (await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "C" + Unique)).Company;
        var (first, second) = (await ServiceAsync(Fixture, _tenant, "1" + Unique), await ServiceAsync(Fixture, _tenant, "2" + Unique));
        await AssignAsync(Fixture, _tenant, (second, UsageKind.SALE), Depot(company));
        await AssignAsync(Fixture, _tenant, (first, UsageKind.SALE), Depot(company, to: Assigned.AddDays(5)));
        await AssignAsync(Fixture, _tenant, (first, UsageKind.SALE), Depot(company, Assigned.AddDays(6)));
        await AssignAsync(Fixture, _tenant, (first, UsageKind.PURCHASE), Depot(company, Today.AddDays(1)));
        await using var context = Fixture.CreateContext(_tenant);
        var store = new UsageAssignmentReadStore(context);
        var all = new UsageAssignmentFilter(On(Today)) { PartyId = company, BusinessUnitCode = "DEPOT" };
        async Task<List<string>> FindAsync(UsageAssignmentFilter filter) =>
            [.. (await store.SearchAsync(filter, new UsageAssignmentWindow(50), Ct)).Items.Select(i => $"{i.ServiceCode[..1]}:{i.UsageKind}:{i.DisplayStatus}")];

        var seen = new List<(string Code, string Kind, Guid Id)>();
        UsageAssignmentPosition? after = null;
        do
        {
            var page = await store.SearchAsync(all, new UsageAssignmentWindow(1, after), Ct);
            seen.AddRange(page.Items.Select(i => (i.ServiceCode, i.UsageKind, i.Id)));
            after = page.Last;
        }
        while (after is not null);

        seen.Select(s => s.Code[..1] + s.Kind).Should().Equal("1PURCHASE", "1SALE", "1SALE", "2SALE");
        seen.Should().OnlyHaveUniqueItems();
        (await FindAsync(all with { Status = AssignmentStatusFilter.Current })).Should().Equal("1:SALE:Current", "2:SALE:Current");
        (await FindAsync(all with { Status = AssignmentStatusFilter.Expired })).Should().Equal("1:SALE:Expired");
        (await FindAsync(all with { Status = AssignmentStatusFilter.History })).Should().Equal("1:SALE:Expired");
        (await FindAsync(all with { Status = AssignmentStatusFilter.Scheduled })).Should().Equal("1:PURCHASE:Scheduled");
        (await FindAsync(all with { Status = AssignmentStatusFilter.Ended })).Should().BeEmpty();
        (await FindAsync(all with { Kind = UsageKind.PURCHASE })).Should().HaveCount(1);
        (await FindAsync(all with { BusinessUnitCode = "TRANSPORT" })).Should().BeEmpty();

        var other = Guid.NewGuid();
        await Fixture.ProjectTenantAsync(other);
        await using var adversary = Fixture.CreateContext(other);
        (await new UsageAssignmentReadStore(adversary).SearchAsync(all, new UsageAssignmentWindow(50), Ct)).Items.Should().BeEmpty();
        (await new ServiceRepository(adversary).GetCompanyUnitAsync(new CompanyUnit(company, "DEPOT"), (Today, Today), Ct)).CompanyExists.Should().BeFalse();
    }

    [Fact]
    public async Task Retirar_el_uso_borra_sus_asociaciones_y_el_motor_no_deja_mezclar_tenants_ni_cerrarla_a_medias()
    {
        RequireSqlServer();
        var company = (await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "D" + Unique)).Company;
        var service = await ServiceAsync(Fixture, _tenant, "D" + Unique);
        await AssignAsync(Fixture, _tenant, (service, UsageKind.SALE), Depot(company));
        await AssignAsync(Fixture, _tenant, (service, UsageKind.PURCHASE), Depot(company));
        var other = Guid.NewGuid();
        await Fixture.ProjectTenantAsync(other);
        var foreign = (await UnidadesYRelacionesTest.SeedAsync(Fixture, other, "D" + Unique)).Company;
        await using var context = Fixture.CreateContext(_tenant);

        var mixed = () => context.Database.ExecuteSqlAsync($"UPDATE [mdm].[ServiceUsageAssignments] SET [PartyId] = {foreign} WHERE [ServiceId] = {service}", Ct);
        await mixed.Should().ThrowAsync<SqlException>("la empresa es del mismo tenant");
        var halfEnded = () => context.Database.ExecuteSqlAsync($"UPDATE [mdm].[ServiceUsageAssignments] SET [StatusId] = 2 WHERE [ServiceId] = {service}", Ct);
        await halfEnded.Should().ThrowAsync<SqlException>("terminada, dice cuándo y quién");

        var repository = new ServiceRepository(context);
        var loaded = (await repository.GetAsync(service, Ct))!;
        loaded.RemoveUsage(UsageKind.PURCHASE, await OperationAsync(repository)).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(loaded, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        (await context.ServiceUsageAssignments.AsNoTracking().Where(a => a.ServiceId == service).Select(a => a.KindId).ToListAsync(Ct)).Should().Equal((byte)UsageKind.SALE.Id);
    }
}

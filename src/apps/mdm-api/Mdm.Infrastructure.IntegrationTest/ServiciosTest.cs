using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Reference.Abstractions;
using Mdm.Application.Services.Abstractions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Los servicios y sus catálogos tributarios (D-111) contra SQL Server real.</summary>
[Collection(MsSqlCollection.Name)]
public sealed class ServiciosTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateOnly Today = new(2026, 12, 30);
    private static readonly DateOnly Start = new(2026, 1, 1);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    /// <summary>Un borrador de venta con su tratamiento en el Perú, según los catálogos de la base; sin guardar.</summary>
    internal static async Task<Service> DraftAsync(MdmDbContext context, string code, string name = "Distribución") => Service.Draft(
        new NewService(
            ServiceCode.Create(code),
            new ServiceData(name, "TRANSPORT", "DAY") { ValidFrom = Start },
            [new NewUsage(UsageKind.SALE, null, [new TreatmentData("PE", "PE-10", "PE-037", new Validity(Start, null))])]),
        await OperationAsync(context)).Value;

    private static async Task<ServiceOperation> OperationAsync(MdmDbContext context, string actor = "ana") =>
        new(ActorId.Create(actor), Today, await new ServiceRepository(context).GetCatalogsAsync(Ct)) { Now = DateTimeOffset.UtcNow, CanApprove = true };

    private async Task<Guid> SaveAsync(string code, string name = "Distribución", Guid? tenant = null)
    {
        await using var context = Fixture.CreateContext(tenant);
        var service = await DraftAsync(context, code, name);
        await new ServiceRepository(context).AddAsync(service, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        return service.ServiceId;
    }

    private async Task WriteAsync(Guid id, Func<Service, ServiceOperation, Result> change, string actor = "ana")
    {
        await using var context = Fixture.CreateContext();
        var repository = new ServiceRepository(context);
        var service = (await repository.GetAsync(id, Ct))!;
        var result = change(service, await OperationAsync(context, actor));
        result.IsSuccess.Should().BeTrue(result.IsFailure ? result.Error : string.Empty);
        await repository.UpdateAsync(service, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }

    private async Task ActivateAsync(Guid id)
    {
        await WriteAsync(id, (s, o) => s.RequestActivation("Listo", o));
        await WriteAsync(id, (s, o) => s.ApproveActivation("Conforme", o), "bruno");
    }

    [Fact]
    public async Task Uno_que_aun_no_empieza_se_descontinua_y_acaba_el_dia_en_que_empezaba()
    {
        RequireSqlServer();
        var start = Today.AddDays(30);
        var id = await SaveAsync("F" + Unique);
        await WriteAsync(id, (s, o) => s.Change(s.Data with { ValidFrom = start }, o));
        await ActivateAsync(id);

        await WriteAsync(id, (s, o) => s.Discontinue("Ya no se presta", o));

        await using var context = Fixture.CreateContext();
        var ended = (await new ServiceRepository(context).GetAsync(id, Ct))!;
        (ended.Status, ended.Data.ValidFrom, ended.Data.ValidTo).Should().Be((ServiceStatus.Discontinued, (DateOnly?)start, (DateOnly?)start));
    }

    /// <summary>G-785: quién editó sale del historial, aunque la solicitud se retire y se repita; crear, pedir, retirar y rechazar no es editar.</summary>
    [Fact]
    public async Task Quien_edito_el_borrador_se_recuerda_mientras_la_solicitud_espera()
    {
        RequireSqlServer();
        var id = await SaveAsync("E" + Unique);
        await WriteAsync(id, (s, o) => s.Change(s.Data with { Name = "Otro nombre" }, o), "bea");
        await WriteAsync(id, (s, o) => s.BlockUsage(UsageKind.SALE, null, o), "eva");
        await WriteAsync(id, (s, o) => s.UnblockUsage(UsageKind.SALE, null, o), "bea");
        await WriteAsync(id, (s, o) => s.Change(s.Data with { Name = "Otro más" }, o), "Ana");
        await WriteAsync(id, (s, o) => s.RequestActivation(null, o), "carlos");
        await WriteAsync(id, (s, o) => s.RejectActivation("Falta un dato", o), "diana");
        await WriteAsync(id, (s, o) => s.RequestActivation(null, o), "carlos");

        await using var context = Fixture.CreateContext();
        var pending = (await new ServiceRepository(context).GetAsync(id, Ct))!;
        var read = (await new ServiceReadStore(context).GetAsync(id, Today, Ct))!;

        read.ActivationRequest!.EditedBy.Should().Equal(["bea", "eva", "Ana"], "quien lo creó se llama ana, no Ana");
        foreach (var editor in new[] { "bea", "eva", "Ana" })
        {
            pending.ApproveActivation(null, await OperationAsync(context, editor)).Error.Should().Be(ServiceErrors.SelfApproval);
        }

        pending.ApproveActivation(null, await OperationAsync(context, "diana")).IsSuccess.Should().BeTrue();
    }

    private async Task<List<string>> CodesAsync(ServiceFilter filter)
    {
        await using var context = Fixture.CreateContext();
        var rows = await new ServiceReadStore(context).ListAsync(filter with { Search = filter.Search ?? Unique }, new ServiceWindow(50), Ct);
        return [.. rows.Items.Select(i => i.Code)];
    }

    [Fact]
    public async Task La_carga_inicial_trae_los_codigos_de_SUNAT_sus_tasas_fechadas_y_los_perfiles()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var store = new ReferenceReadStore(context);

        var affectations = await store.ListTaxAffectationTypesAsync(new CountryCatalogFilter("PE", IncludeInactive: true), Ct);
        var detractions = await store.ListDetractionCodesAsync(new CountryCatalogFilter("PE", IncludeInactive: true), Today, Ct);

        affectations.Should().HaveCount(18).And.OnlyContain(a => a.IsActive && a.Code == "PE-" + a.OfficialCode);
        detractions.Should().HaveCount(37);
        detractions.Where(d => d.Rates.Count > 0).Should().HaveCount(4).And.OnlyContain(d => d.Rates.Single().RatePercent == 12m);
        (await store.ListTaxAffectationTypesAsync(new CountryCatalogFilter("CL", IncludeInactive: true), Ct)).Should().BeEmpty();
        (await store.ListAdditionalDataProfilesAsync(includeInactive: true, Ct)).Should().HaveCount(4);
    }

    [Fact]
    public async Task Se_guarda_entero_y_se_lee_igual_con_su_historial()
    {
        RequireSqlServer();
        var id = await SaveAsync("A" + Unique);
        await WriteAsync(id, (s, o) => s.AddUsage(new NewUsage(UsageKind.PURCHASE, "CARRIER", [new TreatmentData("PE", "PE-40", null, new Validity(Start, null))]), o));
        await ActivateAsync(id);
        await WriteAsync(id, (s, o) => s.BlockUsage(UsageKind.SALE, "Revisión", o));

        await using var context = Fixture.CreateContext();
        var store = new ServiceReadStore(context);
        var read = (await store.GetAsync(id, Today, Ct))!;

        (read.Code, read.Status, read.Version, read.IsCurrent, read.ActivationRequest).Should().Be(("A" + Unique, "Active", 8, true, null));
        (read.CreatedBy, read.ActivationRequestedBy, read.ActivatedBy, read.UpdatedBy).Should().Be(("ana", "ana", "bruno", "ana"));
        read.Usages.Select(u => (u.Kind, u.Status, u.RequiredSupplierRoleTypeCode, u.EverActivated)).Should().Equal(
            ("SALE", "Blocked", null, true), ("PURCHASE", "Open", "CARRIER", true));
        read.Usages[0].TaxTreatments.Should().ContainSingle().Which.DetractionCode.Should().Be("PE-037");
        var history = (await store.ListHistoryAsync(id, (long.MaxValue, 50), Ct))!;
        history.Select(h => h.Version).Should().Equal(8, 7, 6, 5, 4, 3, 2, 1);
        (history[0].EventType, history[0].UsageKind, history[0].Reason).Should().Be((ServiceEventTypes.UsageBlocked, "SALE", "Revisión"));
        history[1].Comment.Should().Be("Conforme");
    }

    [Fact]
    public async Task Retirar_un_uso_o_un_tratamiento_lo_borra_y_vencerlo_lo_conserva()
    {
        RequireSqlServer();
        var id = await SaveAsync("B" + Unique);
        await WriteAsync(id, (s, o) => s.AddUsage(new NewUsage(UsageKind.PURCHASE, null, [new TreatmentData("PE", "PE-10", null, new Validity(Start, null))]), o));
        await WriteAsync(id, (s, o) => s.RemoveUsage(UsageKind.PURCHASE, o));
        await WriteAsync(id, (s, o) => s.EndTreatment(new TreatmentRef(UsageKind.SALE, s.Usages[0].Treatments[0].Id), new TreatmentEnd(new DateOnly(2026, 6, 30), null), o));
        await WriteAsync(id, (s, o) => s.AddTreatment(UsageKind.SALE, new TreatmentData("PE", "PE-20", null, new Validity(new DateOnly(2026, 7, 1), null)), o));
        await using var context = Fixture.CreateContext();

        var usage = (await new ServiceReadStore(context).GetAsync(id, Today, Ct))!.Usages.Should().ContainSingle().Subject;

        usage.TaxTreatments.Select(t => (t.TaxAffectationTypeCode, t.IsCurrent)).Should().BeEquivalentTo([("PE-10", false), ("PE-20", true)]);
        await WriteAsync(id, (s, o) => s.RemoveTreatment(new TreatmentRef(UsageKind.SALE, s.Usages[0].Treatments.Single(t => t.Data.AffectationCode == "PE-20").Id), o));
        (await context.ServiceTaxTreatments.CountAsync(t => t.ServiceId == id, Ct)).Should().Be(1);
    }

    [Fact]
    public async Task Cada_filtro_encuentra_lo_suyo_y_los_descartados_solo_si_se_piden()
    {
        RequireSqlServer();
        var (draft, pending, active, discarded) = ("D" + Unique, "P" + Unique, "V" + Unique, "X" + Unique);
        await SaveAsync(draft, "Almacén " + Unique);
        await WriteAsync(await SaveAsync(pending), (s, o) => s.RequestActivation(null, o));
        await ActivateAsync(await SaveAsync(active));
        await WriteAsync(await SaveAsync(discarded), (s, o) => s.Discard(null, o));
        var all = new ServiceFilter(Today);

        (await CodesAsync(all)).Should().Equal(draft, pending, active);
        (await CodesAsync(all with { Descending = true })).Should().Equal(active, pending, draft);
        (await CodesAsync(all with { Status = ServiceStatus.Discarded })).Should().Equal(discarded);
        (await CodesAsync(all with { ActivationPending = true })).Should().Equal(pending);
        (await CodesAsync(all with { UsableOnly = true })).Should().Equal(active);
        (await CodesAsync(new ServiceFilter(Start.AddDays(-1)) { UsableOnly = true })).Should().BeEmpty();
        (await CodesAsync(all with { UsableOnly = true, Usage = UsageKind.PURCHASE })).Should().BeEmpty();
        (await CodesAsync(all with { Usage = UsageKind.SALE, CategoryCode = "TRANSPORT", UnitOfMeasureCode = "DAY", IsIntegrated = false })).Should().HaveCount(3);
        (await CodesAsync(all with { UpdatedSince = DateTimeOffset.UtcNow.AddHours(-1), Sort = ServiceSort.UpdatedAt })).Should().Equal(active);
        (await CodesAsync(all with { Search = "ALMACEN " + Unique })).Should().Equal(draft);
    }

    [Theory]
    [InlineData(ServiceSort.Code)]
    [InlineData(ServiceSort.Name)]
    [InlineData(ServiceSort.CreatedAt)]
    [InlineData(ServiceSort.UpdatedAt)]
    public async Task El_cursor_recorre_todo_sin_repetir_ni_saltar(ServiceSort sort)
    {
        RequireSqlServer();
        var saved = new List<Guid>();
        foreach (var n in Enumerable.Range(1, 5))
        {
            saved.Add(await SaveAsync($"{n}{Unique}", "Mismo nombre"));
        }

        foreach (var descending in new[] { false, true })
        {
            await using var context = Fixture.CreateContext();
            var store = new ServiceReadStore(context);
            var filter = new ServiceFilter(Today) { Search = Unique, Sort = sort, Descending = descending, IncludeTreatments = true };
            var seen = new List<Guid>();
            ServicePosition? after = null;
            do
            {
                var page = await store.ListAsync(filter, new ServiceWindow(2, after), Ct);
                page.Items.Should().OnlyContain(i => i.Usages.Single().TaxTreatments!.Count == 1);
                seen.AddRange(page.Items.Select(i => i.Id));
                after = page.Last;
            }
            while (after is not null);

            seen.Should().HaveCount(5).And.BeEquivalentTo(saved);
        }
    }

    [Fact]
    public async Task El_motor_no_deja_repetir_el_codigo_en_un_tenant_ni_pisar_un_cambio_ni_mezclar_paises()
    {
        RequireSqlServer();
        var id = await SaveAsync("C" + Unique);
        var repeated = () => SaveAsync("C" + Unique);
        (await repeated.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(DuplicateKeyConflictException.ServiceCode);

        await using var first = Fixture.CreateContext();
        var repository = new ServiceRepository(first);
        var mine = (await repository.GetAsync(id, Ct))!;
        await WriteAsync(id, (s, o) => s.BlockUsage(UsageKind.SALE, null, o));
        mine.Change(mine.Data with { Name = "Otro" }, await OperationAsync(first)).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(mine, Ct);
        var save = () => new SqlServerUnitOfWork(first).SaveChangesAsync(Ct);
        await save.Should().ThrowAsync<ConcurrencyConflictException>();

        await using var context = Fixture.CreateContext();
        var mixed = () => context.Database.ExecuteSqlAsync($"UPDATE [mdm].[ServiceTaxTreatments] SET [CountryCode] = 'CL' WHERE [ServiceId] = {id}", Ct);
        await mixed.Should().ThrowAsync<SqlException>("un código tributario es del país del tratamiento");
    }

    [Fact]
    public async Task Otro_tenant_ni_lo_ve_ni_le_ocupa_el_codigo()
    {
        RequireSqlServer();
        var id = await SaveAsync("T" + Unique);
        var other = Guid.NewGuid();
        await Fixture.ProjectTenantAsync(other);
        await using var context = Fixture.CreateContext(other);

        (await new ServiceRepository(context).GetAsync(id, Ct)).Should().BeNull();
        (await new ServiceReadStore(context).ListHistoryAsync(id, (long.MaxValue, 5), Ct)).Should().BeNull();
        (await SaveAsync("T" + Unique, tenant: other)).Should().NotBe(id);
    }
}

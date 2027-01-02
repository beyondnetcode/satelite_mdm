using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.PartyRelationships;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using Mdm.Domain.PartyRelationships;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Las unidades de negocio de una empresa y las relaciones entre socios contra SQL Server real (D-114).</summary>
[Collection(MsSqlCollection.Name)]
public sealed class UnidadesYRelacionesTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateOnly Today = new(2026, 6, 15);

    private readonly Guid _tenant = MsSqlContainerFixture.ProjectedTenants[0];

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    /// <summary>Lo que siembra una prueba: la empresa, su asignación y el sistema que usa.</summary>
    internal sealed record Seeded(Guid Company, Guid Assignment, Guid System);

    /// <summary>Una empresa del grupo con la unidad «DEPOT» y un sistema: el que se da, o uno nuevo de ese tenant. Queda en la versión 2.</summary>
#pragma warning disable S107 // La base, el tenant, el prefijo y el sistema ya guardado, si se reutiliza.
    internal static async Task<Seeded> SeedAsync(MsSqlContainerFixture fixture, Guid tenant, string code, Guid? existing = null)
#pragma warning restore S107
    {
        await using var context = fixture.CreateContext(tenant);
        var repository = new PartyRepository(context);
        if (existing is null)
        {
            var created = ExternalSystem.Register(
                SystemCode.Create(code + "S"),
                new ExternalSystemData("Sistema", SystemOrigin.GROUP, AcceptsReferences: false) { Instances = [new ExternalSystemInstance("PRD", "Producción", true)] },
                Actor).Value;
            await new ExternalSystemRepository(context).AddAsync(created, Ct);
            await context.SaveChangesAsync(Ct);
        }

        var systemCode = await context.ExternalSystems.Where(s => existing == null ? s.Code == code + "S" : s.Id == existing).Select(s => s.Code).SingleAsync(Ct);
        var systems = await repository.FindSystemsAsync([systemCode], Ct);
        var operation = new PartyOperation(
            Actor, Today, await repository.GetCatalogsAsync(Ct), new PartyFacts { BusinessUnitIsActive = await repository.IsBusinessUnitActiveAsync("DEPOT", Ct), Systems = systems });
        var party = Party.Register(
            new NewParty(
                PartyType.ORGANIZATION,
                Code.Create(code),
                new PartyNames("Empresa " + code, null),
                new NewIdentifier(new IdentifierKey("PE", "PE-RUC", NewRuc()), new DateOnly(2026, 1, 1)) { IsPrimary = true },
                [new NewRole(RoleType.InternalCompany, new Validity(new DateOnly(2026, 1, 1), null), null)]),
            operation).Value;
        var terms = new AssignmentTerms(null) { Observations = "Propia", Systems = [new NewSystemUse(systemCode, "PRD", null)] };
        var assigned = party.AssignBusinessUnit(new NewAssignment("DEPOT", Today, terms), operation);
        assigned.IsSuccess.Should().BeTrue(assigned.IsFailure ? assigned.Error : string.Empty);
        await repository.AddAsync(party, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        return new Seeded(party.PartyId, assigned.Value, systems[systemCode].Id);
    }

    internal static async Task<Guid> RelateAsync(MsSqlContainerFixture fixture, Guid tenant, (Guid From, Guid To) ends)
    {
        await using var context = fixture.CreateContext(tenant);
        var repository = new PartyRelationshipRepository(context);
        var terms = new RelationshipTerms(ends.From, ends.To, "PARENT_OF", new Validity(Today, null));
        var started = PartyRelationship.Start(terms, await repository.GetFactsAsync(terms, Ct), Actor);
        started.IsSuccess.Should().BeTrue(started.IsFailure ? started.Error : string.Empty);
        await repository.AddAsync(started.Value, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        return started.Value.RelationshipId;
    }

    /// <summary>Una relación que empieza en diez días y se anula antes (D-141).</summary>
    internal static async Task<Guid> AnnulledAsync(MsSqlContainerFixture fixture, Guid tenant, (Guid From, Guid To) ends)
    {
        await using var context = fixture.CreateContext(tenant);
        var repository = new PartyRelationshipRepository(context);
        var terms = new RelationshipTerms(ends.From, ends.To, "PARENT_OF", new Validity(Today.AddDays(10), null));
        var relationship = PartyRelationship.Start(terms, (await repository.GetFactsAsync(terms, Ct)) with { Overlaps = false }, Actor).Value;
        await repository.AddAsync(relationship, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);

        await using var second = fixture.CreateContext(tenant);
        repository = new PartyRelationshipRepository(second);
        var stored = (await repository.GetAsync(relationship.RelationshipId, Ct))!;
        stored.End(null, Today, Actor).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(stored, Ct);
        await new SqlServerUnitOfWork(second).SaveChangesAsync(Ct);
        return relationship.RelationshipId;
    }

    private static string NewRuc()
    {
        int[] weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
        var body = "20" + System.Security.Cryptography.RandomNumberGenerator.GetInt32(100_000_000).ToString("D8", System.Globalization.CultureInfo.InvariantCulture);
        var digit = (11 - (weights.Select((w, i) => w * (body[i] - '0')).Sum() % 11)) % 10;
        return body + digit.ToString(System.Globalization.CultureInfo.InvariantCulture);
    }

    [Fact]
    public async Task La_migracion_carga_las_unidades_y_los_tipos_de_relacion()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Guid.Empty);

        (await new BusinessUnitReadStore(context).ListAsync(Ct)).Select(u => (u.Code, u.IsActive, u.Version))
            .Should().Equal(("DEPOT", true, 1L), ("EMPTY_CONTAINERS", true, 1L), ("TRANSPORT", true, 1L));
        var kinds = await new PartyReadStore(context).ListRelationshipKindsAsync(Ct);
        kinds.Select(k => k.Code).Should().Equal("AGENT_OF", "GROUP_MEMBER_OF", "PARENT_OF");
        kinds[0].Should().Match<Mdm.Application.Parties.DTOs.RelationshipKindDto>(k => k.FromRoleRequired && k.ToRoleTypeCodes.Count == 0 && k.UpdatedAt == null);
        kinds[0].FromRoleTypeCodes.Should().Equal("CUSTOMS_BROKER", "FREIGHT_FORWARDER", "SHIPPING_AGENT");
        (await new PartyRepository(context).GetCatalogsAsync(Ct)).RoleTypes[RoleType.InternalCompany].AllowsBusinessUnits.Should().BeTrue();
    }

    [Fact]
    public async Task Una_asignacion_vuelve_como_se_guardo_y_quitar_un_sistema_no_lo_borra()
    {
        RequireSqlServer();
        var seeded = await SeedAsync(Fixture, _tenant, "A" + Unique);
        await using (var context = Fixture.CreateContext(_tenant))
        {
            var repository = new PartyRepository(context);
            var party = (await repository.GetAsync(seeded.Company, Ct))!;
            var assignment = party.FindAssignment(seeded.Assignment)!;
            (assignment.Observations, assignment.Systems.Single().InstanceCode, assignment.Audit.CreatedBy).Should().Be(("Propia", "PRD", "prueba"));

            var operation = new PartyOperation(Actor, Today.AddDays(5), await repository.GetCatalogsAsync(Ct), new PartyFacts());
            party.ChangeAssignment(seeded.Assignment, new AssignmentTerms(null), operation).IsSuccess.Should().BeTrue();
            await repository.UpdateAsync(party, Ct);
            await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        }

        await using var reading = Fixture.CreateContext(_tenant);
        var use = (await new PartyRepository(reading).GetAsync(seeded.Company, Ct))!.FindAssignment(seeded.Assignment)!.Systems.Single();
        (use.AddedOn, use.RemovedOn).Should().Be((Today, Today.AddDays(5)));
        var store = new BusinessUnitAssignmentReadStore(reading);
        (await store.ListAsync(seeded.Company, new AssignmentDay(Today.AddDays(5), Today.AddDays(5), OnlySystemsInUse: false), Ct))!.Items.Single().Systems.Should().ContainSingle();
        (await store.ListAsync(seeded.Company, new AssignmentDay(Today.AddDays(5), Today.AddDays(5), OnlySystemsInUse: true), Ct))!.Items.Single().Systems.Should().BeEmpty();
    }

    /// <summary>La base repite las reglas que no pueden depender de quién escribe.</summary>
    [Fact]
    public async Task La_base_rechaza_lo_que_las_reglas_no_admiten()
    {
        RequireSqlServer();
        var mine = await SeedAsync(Fixture, _tenant, "A" + Unique);
        var sister = await SeedAsync(Fixture, _tenant, "C" + Unique);
        var foreign = await SeedAsync(Fixture, MsSqlContainerFixture.ProjectedTenants[1], "B" + Unique);

        async Task RejectsAsync(string constraint, Action<MdmDbContext> change)
        {
            await using var context = Fixture.CreateContext(_tenant);
            change(context);
            var save = () => context.SaveChangesAsync(Ct);
            (await save.Should().ThrowAsync<DbUpdateException>()).Which.InnerException.Should().BeOfType<SqlException>().Which.Message.Should().Contain(constraint);
        }

        PartyRelationshipRecord Relation(Guid from, Guid to) => new()
        {
            Id = Guid.NewGuid(), TenantId = _tenant, FromPartyId = from, ToPartyId = to, KindCode = "PARENT_OF", ValidFrom = Today, StatusId = 1, Version = 1, CreatedBy = "x", AuditTimeSpan = string.Empty,
        };
        PartyBusinessUnitSystemRecord Use(Guid system) => new() { Id = Guid.NewGuid(), TenantId = _tenant, AssignmentId = mine.Assignment, ExternalSystemId = system, AddedOn = Today };

        await RejectsAsync("FK_PartyRelationships_ToPartyId", c => c.PartyRelationships.Add(Relation(mine.Company, foreign.Company)));
        await RejectsAsync("CK_PartyRelationships_Ends", c => c.PartyRelationships.Add(Relation(mine.Company, mine.Company)));
        // Solo una terminada, y solo el día anterior a su «desde» (D-141).
        foreach (var (status, end) in new[] { ((byte)1, -1), ((byte)2, -2) })
        {
            var inverted = Relation(mine.Company, sister.Company);
            (inverted.StatusId, inverted.ValidTo) = (status, Today.AddDays(end));
            await RejectsAsync("CK_PartyRelationships_Validity", c => c.PartyRelationships.Add(inverted));
        }

        await RejectsAsync("FK_PartyBusinessUnitSystems_ExternalSystemId", c => c.PartyBusinessUnitSystems.Add(Use(foreign.System)));
        await RejectsAsync("UX_PartyBusinessUnitSystems_InUse", c => c.PartyBusinessUnitSystems.Add(Use(mine.System)));
    }

    /// <summary>D-141: se lee como anulada, no cuenta como vigente ningún día y deja libres sus fechas y su sentido.</summary>
    [Fact]
    public async Task Una_relacion_anulada_se_lee_como_tal_y_no_bloquea_otra_en_sus_fechas()
    {
        RequireSqlServer();
        var (a, b) = (await SeedAsync(Fixture, _tenant, "A" + Unique), await SeedAsync(Fixture, _tenant, "B" + Unique));
        var id = await AnnulledAsync(Fixture, _tenant, (a.Company, b.Company));
        await using var context = Fixture.CreateContext(_tenant);
        var store = new PartyRelationshipReadStore(context);
        var from = Today.AddDays(10);

        foreach (var day in new[] { from.AddDays(-1), from, from.AddDays(1) })
        {
            (await store.GetAsync(id, day, Ct))!.Should().Match<PartyRelationshipDto>(r => r.Status == "Ended" && !r.IsCurrent && r.ValidFrom == from && r.ValidTo == from.AddDays(-1) && r.Version == 2);
            (await store.ListAsync(new RelationshipFilter(day) { PartyId = a.Company, CurrentOnly = true }, new RelationshipWindow(10), Ct)).Items.Should().BeEmpty();
        }

        var facts = await new PartyRelationshipRepository(context).GetFactsAsync(new RelationshipTerms(a.Company, b.Company, "PARENT_OF", new Validity(from, null)), Ct);
        var reverse = await new PartyRelationshipRepository(context).GetFactsAsync(new RelationshipTerms(b.Company, a.Company, "PARENT_OF", new Validity(from, null)), Ct);
        (facts.Overlaps, reverse.ClosesCycle).Should().Be((false, false));
    }

    /// <summary>
    /// D-141: los roles de una relación por empezar se miran el día en que empieza, no hoy; la anulada no cuenta. De un tenant y sin su filtro.
    /// </summary>
    [Fact]
    public async Task El_impacto_mira_los_roles_de_una_relacion_por_empezar_el_dia_en_que_empieza()
    {
        RequireSqlServer();
        var (a, b) = (await SeedAsync(Fixture, _tenant, "A" + Unique), await SeedAsync(Fixture, _tenant, "B" + Unique));
        var from = Today.AddDays(10);
        await using var context = Fixture.CreateContext(_tenant);
        var kind = (await new RelationshipKindRepository(context).GetAsync("PARENT_OF", Ct))!;
        var proposed = new ProposedRules(kind, new RoleRules(["SUPPLIER"], kind.Rules.To), Today);
        async Task<List<RelationshipKindImpactItemDto>> AffectedAsync() =>
            [.. (await new RelationshipKindImpactReadStore(context).GetAsync(proposed, new ImpactWindow(200), Ct)).Items.Where(i => i.PartyId == a.Company)];
        async Task<bool> IsInUseAsync() => (await new RelationshipKindRepository(context).GetFactsAsync(kind, (proposed.Rules, Today), Ct)).IsInUse;
        async Task GiveSupplierAsync(DateOnly since, DateOnly? until)
        {
            await context.PartyRoles.Where(r => r.PartyId == a.Company && r.RoleTypeCode == "SUPPLIER").ExecuteDeleteAsync(Ct);
            context.PartyRoles.Add(new PartyRoleRecord
            {
                Id = Guid.NewGuid(), TenantId = _tenant, PartyId = a.Company, RoleTypeCode = "SUPPLIER", StatusId = 1, ValidFrom = since, ValidTo = until,
            });
            await context.SaveChangesAsync(Ct);
            context.ChangeTracker.Clear();
        }

        await AnnulledAsync(Fixture, _tenant, (a.Company, b.Company));
        (await AffectedAsync()).Should().BeEmpty("la anulada no cuenta");

        var terms = new RelationshipTerms(a.Company, b.Company, "PARENT_OF", new Validity(from, null));
        var repository = new PartyRelationshipRepository(context);
        await repository.AddAsync(PartyRelationship.Start(terms, await repository.GetFactsAsync(terms, Ct), Actor).Value, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        context.ChangeTracker.Clear();

        (await AffectedAsync()).Should().ContainSingle().Which.Should().Match<RelationshipKindImpactItemDto>(i => i.ValidFrom == from && i.End == "from" && i.RoleTypeCodes.Single() == "INTERNAL_COMPANY");
        (await IsInUseAsync()).Should().BeTrue();
        await GiveSupplierAsync(Today, from.AddDays(-1));
        (await AffectedAsync()).Should().ContainSingle("el rol que queda vence antes de que empiece");
        await GiveSupplierAsync(from, null);
        (await AffectedAsync()).Should().BeEmpty("ese día ya tiene uno de los que quedan, aunque hoy no");
    }

    [Fact]
    public async Task Las_altas_de_relaciones_de_un_tenant_van_de_una_en_una_y_las_de_otro_no_esperan()
    {
        RequireSqlServer();
        await using var first = Fixture.CreateContext(_tenant);
        await using var second = Fixture.CreateContext(_tenant);
        await using var other = Fixture.CreateContext(MsSqlContainerFixture.ProjectedTenants[1]);
        var held = await new PartyRelationshipRepository(first).LockStartsAsync("PARENT_OF", Ct);

        var waiting = new PartyRelationshipRepository(second).LockStartsAsync("PARENT_OF", Ct);
        await (await new PartyRelationshipRepository(other).LockStartsAsync("PARENT_OF", Ct)).DisposeAsync();
        await Task.Delay(300, Ct);
        waiting.IsCompleted.Should().BeFalse();

        await held.DisposeAsync();
        await (await waiting).DisposeAsync();
    }

    [Fact]
    public async Task Cambiar_la_regla_de_un_tipo_espera_a_las_altas_que_lo_usan_y_las_hace_esperar()
    {
        RequireSqlServer();
        await using var first = Fixture.CreateContext(_tenant);
        await using var other = Fixture.CreateContext(MsSqlContainerFixture.ProjectedTenants[1]);
        await using var admin = Fixture.CreateContext(_tenant);
        var (mine, theirs, kinds) = (new PartyRelationshipRepository(first), new PartyRelationshipRepository(other), new RelationshipKindRepository(admin));

        // Dos tenants comparten el tipo; otro tipo no espera a nadie.
        var starting = await mine.LockStartsAsync("PARENT_OF", Ct);
        await (await theirs.LockStartsAsync("PARENT_OF", Ct)).DisposeAsync();
        await (await kinds.LockRulesAsync("AGENT_OF", Ct)).DisposeAsync();
        var changing = kinds.LockRulesAsync("PARENT_OF", Ct);
        await Task.Delay(300, Ct);
        changing.IsCompleted.Should().BeFalse();
        await starting.DisposeAsync();

        var rules = await changing;
        var waiting = theirs.LockStartsAsync("PARENT_OF", Ct);
        await Task.Delay(300, Ct);
        waiting.IsCompleted.Should().BeFalse();
        await rules.DisposeAsync();
        await (await waiting).DisposeAsync();
    }

    [Fact]
    public async Task Terminar_una_relacion_ya_cambiada_choca_por_concurrencia()
    {
        RequireSqlServer();
        var (a, b) = (await SeedAsync(Fixture, _tenant, "A" + Unique), await SeedAsync(Fixture, _tenant, "B" + Unique));
        var id = await RelateAsync(Fixture, _tenant, (a.Company, b.Company));
        await using var first = Fixture.CreateContext(_tenant);
        await using var second = Fixture.CreateContext(_tenant);
        var (one, two) = (new PartyRelationshipRepository(first), new PartyRelationshipRepository(second));
        var (mine, theirs) = ((await one.GetAsync(id, Ct))!, (await two.GetAsync(id, Ct))!);

        mine.End(Today, Today, Actor).IsSuccess.Should().BeTrue();
        await one.UpdateAsync(mine, Ct);
        await new SqlServerUnitOfWork(first).SaveChangesAsync(Ct);
        theirs.End(Today, Today, Actor).IsSuccess.Should().BeTrue();
        await two.UpdateAsync(theirs, Ct);

        var save = () => new SqlServerUnitOfWork(second).SaveChangesAsync(Ct);
        await save.Should().ThrowAsync<ConcurrencyConflictException>();
    }
}

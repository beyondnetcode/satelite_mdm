using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Mdm.Application.Common;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Test.Persistence;

/// <summary>
/// Filtro global por tenant (ADR-0010, MDM-SEC-01) y pista de auditoría de solo inserción (ADR-0016,
/// MDM-SEC-05), comprobados sin abrir conexión: las guardas actúan antes de llegar al motor. El filtro
/// sobre SQL Server real lo prueban la suite de integración y la E2E.
/// </summary>
public sealed class AislamientoYAuditoriaTest
{
    private static readonly Guid TenantA = Guid.Parse("a0000000-0000-0000-0000-00000000000a");
    private static readonly Guid TenantB = Guid.Parse("b0000000-0000-0000-0000-00000000000b");

    private static DbContextOptions<MdmDbContext> Options() =>
        new DbContextOptionsBuilder<MdmDbContext>().UseSqlServer("Server=nunca-se-conecta;Database=Mdm").Options;

    private static MdmDbContext ContextFor(Guid? tenant) => new(Options(), new FixedTenant(tenant));

    private static MdmDbContext ContextFor(Guid? tenant, Guid? branch) => new(Options(), new FixedTenant(tenant), new FixedBranch(branch));

    private static TenantRecord NewRecord(Guid owner = default) => new()
    {
        Id = Guid.NewGuid(),
        OwnerTenantId = owner,
        Code = "ORG_" + Guid.NewGuid().ToString("N")[..6],
        Name = "Organización de prueba",
        OrganizationTypeId = 1,
        StatusId = 1,
        Version = 1,
        CreatedBy = "prueba",
        AuditTimeSpan = "0",
    };

    [Theory]
    [InlineData(typeof(TenantRecord))]
    [InlineData(typeof(TenantBranchRecord))]
    [InlineData(typeof(BranchLifecycleEntryRecord))]
    [InlineData(typeof(AuditEntryRecord))]
    public void Toda_tabla_tiene_filtro_global_por_tenant(Type record)
    {
        using var context = ContextFor(TenantA);
        var entity = context.GetService<IDesignTimeModel>().Model.FindEntityType(record)!;

        entity.GetDeclaredQueryFilters().Should().NotBeEmpty("ninguna tabla del maestro se lee sin el filtro de tenant");
    }

    [Theory]
    [InlineData(typeof(TenantBranchRecord))]
    [InlineData(typeof(BranchLifecycleEntryRecord))]
    [InlineData(typeof(AuditEntryRecord))]
    public void Las_tablas_con_sede_suman_el_filtro_por_sede_al_de_tenant(Type record)
    {
        using var context = ContextFor(TenantA);
        var entity = context.GetService<IDesignTimeModel>().Model.FindEntityType(record)!;

        entity.GetDeclaredQueryFilters().Select(f => f.Key)
            .Should().BeEquivalentTo(MdmDbContext.TenantFilter, MdmDbContext.BranchFilter);
    }

    [Fact]
    public void La_organizacion_solo_lleva_el_filtro_de_tenant()
    {
        using var context = ContextFor(TenantA);
        var entity = context.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(TenantRecord))!;

        entity.GetDeclaredQueryFilters().Select(f => f.Key).Should().Equal(MdmDbContext.TenantFilter);
    }

    [Fact]
    public void Con_sede_seleccionada_el_filtro_de_sedes_lleva_la_sede_como_parametro()
    {
        var branch = Guid.Parse("5ede0000-0000-0000-0000-000000000001");
        using var context = ContextFor(TenantA, branch);

        context.CurrentBranchId.Should().Be(branch);
        context.TenantBranches.ToQueryString().Should().Contain(branch.ToString()).And.Contain(TenantA.ToString());
    }

    [Fact]
    public void Sin_contexto_de_sede_o_sin_sede_seleccionada_no_se_acota()
    {
        using var sinContexto = ContextFor(TenantA);
        using var sinSede = ContextFor(TenantA, null);

        sinContexto.CurrentBranchId.Should().BeNull();
        sinSede.CurrentBranchId.Should().BeNull();
    }

    [Fact]
    public void Con_sede_seleccionada_no_se_modifica_otra_sede()
    {
        using var context = ContextFor(TenantA, Guid.NewGuid());
        var other = new TenantBranchRecord { Id = Guid.NewGuid(), TenantId = Guid.NewGuid(), Code = "S2", Name = "Sede 2", CreatedBy = "prueba", AuditTimeSpan = "0" };
        context.TenantBranches.Attach(other);
        other.Name = "Renombrada";

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*seleccionada*");
    }

    [Fact]
    public void Con_sede_seleccionada_no_se_borra_otra_sede()
    {
        using var context = ContextFor(TenantA, Guid.NewGuid());
        var other = new TenantBranchRecord { Id = Guid.NewGuid(), TenantId = Guid.NewGuid(), Code = "S2", Name = "Sede 2", CreatedBy = "prueba", AuditTimeSpan = "0" };
        context.TenantBranches.Attach(other);
        context.TenantBranches.Remove(other);

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*seleccionada*");
    }

    [Fact]
    public void El_filtro_de_organizaciones_se_traduce_a_un_where_por_el_tenant_del_llamante()
    {
        using var context = ContextFor(TenantA);

        var sql = context.Tenants.ToQueryString();

        sql.Should().Contain("[OwnerTenantId] = @");
        sql.Should().Contain(TenantA.ToString(), "el tenant viaja como parámetro de la consulta");
    }

    [Fact]
    public void Sin_tenant_el_filtro_compara_con_el_guid_vacio_y_no_devuelve_nada()
    {
        using var context = ContextFor(null);

        context.CurrentTenantId.Should().Be(Guid.Empty);
        context.Tenants.ToQueryString().Should().Contain(Guid.Empty.ToString());
    }

    [Fact]
    public void Sin_tenant_no_se_guarda_nada()
    {
        using var context = ContextFor(null);
        context.Tenants.Add(NewRecord());

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*No hay tenant*");
    }

    [Fact]
    public async Task Una_fila_de_otro_tenant_no_se_modifica()
    {
        await using var context = ContextFor(TenantA);
        var foreign = NewRecord(TenantB);
        context.Tenants.Attach(foreign);
        foreign.Name = "Renombrada desde A";

        var act = () => context.SaveChangesAsync();

        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("*otro tenant*");
    }

    [Fact]
    public void Una_fila_nueva_con_el_dueno_de_otro_tenant_se_rechaza()
    {
        using var context = ContextFor(TenantA);
        context.Tenants.Add(NewRecord(TenantB));

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*otro tenant*");
    }

    [Fact]
    public void Un_asiento_de_auditoria_no_se_modifica()
    {
        using var context = ContextFor(TenantA);
        var entry = new AuditEntryRecord { Id = Guid.NewGuid(), OwnerTenantId = TenantA, Action = "tenant.suspended", ActorId = "prueba" };
        context.AuditEntries.Attach(entry);
        entry.Reason = "reescrito";

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*solo inserción*");
    }

    [Fact]
    public void Un_asiento_de_auditoria_no_se_borra()
    {
        using var context = ContextFor(TenantA);
        var entry = new AuditEntryRecord { Id = Guid.NewGuid(), OwnerTenantId = TenantA, Action = "tenant.archived", ActorId = "prueba" };
        context.AuditEntries.Attach(entry);
        context.AuditEntries.Remove(entry);

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*solo inserción*");
    }

    [Fact]
    public void La_bitacora_de_sede_tampoco_se_modifica()
    {
        using var context = ContextFor(TenantA);
        var entry = new BranchLifecycleEntryRecord { Id = Guid.NewGuid(), TenantId = Guid.NewGuid(), BranchId = Guid.NewGuid(), EpisodeId = 1, ActorId = "prueba", NameSnapshot = "Sede" };
        context.BranchLifecycleEntries.Attach(entry);
        context.BranchLifecycleEntries.Remove(entry);

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*solo inserción*");
    }

    [Fact]
    public void El_registro_de_auditoria_sella_el_instante_al_milisegundo_y_no_toca_otras_filas()
    {
        using var context = ContextFor(TenantA);
        var clock = new FixedClock(new DateTimeOffset(2026, 12, 16, 10, 30, 15, 123, TimeSpan.Zero).AddTicks(4567));
        var trail = new SqlServerAuditTrail(context, clock);

        trail.Append(new AuditEntry("tenant.suspended", Guid.NewGuid(), null, "rosa.medina", "Impago"));

        var added = context.ChangeTracker.Entries<AuditEntryRecord>().Should().ContainSingle().Subject;
        added.State.Should().Be(EntityState.Added);
        added.Entity.Reason.Should().Be("Impago");
        added.Entity.OccurredAt.Should().Be(new DateTimeOffset(2026, 12, 16, 10, 30, 15, 123, TimeSpan.Zero));
        context.ChangeTracker.Entries().Should().HaveCount(1);
    }

    private sealed class FixedTenant(Guid? tenant) : ITenantContext
    {
        public Guid? TenantId => tenant;
    }

    private sealed class FixedBranch(Guid? branch) : IBranchContext
    {
        public Guid? SelectedBranchId => branch;
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}

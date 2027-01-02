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

    private static PartyRecord NewRecord(Guid owner = default) => new()
    {
        Id = Guid.NewGuid(),
        TenantId = owner,
        TypeId = 2,
        Code = "SOC_" + Guid.NewGuid().ToString("N")[..6],
        LegalName = "Socio de prueba",
        StatusId = 1,
        Version = 1,
        CreatedBy = "prueba",
        AuditTimeSpan = "0",
    };

    [Theory]
    [InlineData(typeof(PartyRecord))]
    [InlineData(typeof(EstablishmentRecord))]
    [InlineData(typeof(LocationRecord))]
    [InlineData(typeof(TenantCompanyRecord))]
    [InlineData(typeof(SuccessionAddressReviewRecord))]
    [InlineData(typeof(OutboxMessageRecord))]
    [InlineData(typeof(AuditEntryRecord))]
    public void Toda_tabla_tiene_filtro_global_por_tenant(Type record)
    {
        using var context = ContextFor(TenantA);
        var entity = context.GetService<IDesignTimeModel>().Model.FindEntityType(record)!;

        entity.GetDeclaredQueryFilters().Should().NotBeEmpty("ninguna tabla del maestro se lee sin el filtro de tenant");
    }

    [Theory]
    [InlineData(typeof(PartyRecord))]
    [InlineData(typeof(EstablishmentRecord))]
    [InlineData(typeof(LocationRecord))]
    [InlineData(typeof(TenantCompanyRecord))]
    [InlineData(typeof(SuccessionAddressReviewRecord))]
    [InlineData(typeof(OutboxMessageRecord))]
    [InlineData(typeof(AuditEntryRecord))]
    public void Toda_tabla_lleva_solo_el_filtro_de_tenant(Type record)
    {
        // Decisión del propietario 2026-12-18 (deja sin efecto D-058): no hay filtro por sede.
        using var context = ContextFor(TenantA);
        var entity = context.GetService<IDesignTimeModel>().Model.FindEntityType(record)!;

        entity.GetDeclaredQueryFilters().Select(f => f.Key).Should().Equal(MdmDbContext.TenantFilter);
    }

    [Fact]
    public void Una_tabla_sin_filtro_de_tenant_solo_puede_ser_de_la_plataforma_o_de_la_proyeccion()
    {
        // D-069: quien añada una tabla con datos de un tenant y olvide el filtro lo descubre aquí. La única excepción es la cola de borrados
        // (D-127): la recorre un proceso sin tenant, no guarda datos del tenant y ninguna respuesta de la API enseña sus filas.
        using var context = ContextFor(TenantA);

        var unfiltered = context.GetService<IDesignTimeModel>().Model.GetEntityTypes()
            .Where(e => e.GetDeclaredQueryFilters().Count == 0)
            .Select(e => e.ClrType)
            .Where(t => t.Namespace == typeof(PartyRecord).Namespace && t != typeof(TenantErasureRecord))
            .ToList();

        unfiltered.Should().NotBeEmpty().And.OnlyContain(t => typeof(IPlatformRecord).IsAssignableFrom(t));
    }

    [Theory]
    [InlineData(typeof(CurrencyRecord))]
    [InlineData(typeof(CountryRecord))]
    [InlineData(typeof(CountrySettingsRecord))]
    [InlineData(typeof(UnitOfMeasureRecord))]
    [InlineData(typeof(UnitOfMeasureTaxCodeRecord))]
    [InlineData(typeof(GeoPlaceRecord))]
    [InlineData(typeof(GeoPlaceNameRecord))]
    [InlineData(typeof(OfficialCodeRecord))]
    [InlineData(typeof(CodeSchemeRecord))]
    [InlineData(typeof(SourceLicenseRecord))]
    [InlineData(typeof(CountryTerritorialSchemaRecord))]
    [InlineData(typeof(CountryTerritorialLevelRecord))]
    [InlineData(typeof(TradeLocationFunctionRecord))]
    [InlineData(typeof(ImportBatchRecord))]
    [InlineData(typeof(ImportFileRecord))]
    [InlineData(typeof(ImportDiffRecord))]
    public void Los_datos_de_la_plataforma_no_llevan_tenant(Type record)
    {
        using var context = ContextFor(TenantA);
        var entity = context.GetService<IDesignTimeModel>().Model.FindEntityType(record)!;

        entity.FindProperty("TenantId").Should().BeNull();
        entity.GetDeclaredQueryFilters().Should().BeEmpty();
    }

    [Fact]
    public void El_filtro_de_socios_se_traduce_a_un_where_por_el_tenant_del_llamante()
    {
        using var context = ContextFor(TenantA);

        var sql = context.Parties.ToQueryString();

        sql.Should().Contain("[TenantId] = @");
        sql.Should().Contain(TenantA.ToString(), "el tenant viaja como parámetro de la consulta");
    }

    [Fact]
    public void Sin_tenant_el_filtro_compara_con_el_guid_vacio_y_no_devuelve_nada()
    {
        using var context = ContextFor(null);

        context.CurrentTenantId.Should().Be(Guid.Empty);
        context.Parties.ToQueryString().Should().Contain(Guid.Empty.ToString());
    }

    [Fact]
    public void Sin_tenant_no_se_guarda_nada()
    {
        using var context = ContextFor(null);
        context.Parties.Add(NewRecord());

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*No hay tenant*");
    }

    [Fact]
    public void Sin_tenant_y_con_escrituras_de_plataforma_tampoco_se_guarda_un_dato_de_un_tenant()
    {
        using var context = ContextFor(null);
        context.EnablePlatformWrites();
        context.Parties.Add(NewRecord());

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void Un_lugar_cargado_a_medias_no_se_guarda_porque_su_evento_saldria_incompleto()
    {
        using var context = ContextFor(TenantA);
        var place = new GeoPlaceRecord { Id = Guid.NewGuid(), Path = "PE/PECLL", PathSegment = "PECLL", OfficialName = "Callao", NormalizedName = "callao", CreatedBy = "prueba", Version = 1 };
        context.GeoPlaces.Attach(place);
        place.OfficialName = "El Callao";

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*sin cargar sus nombres*");
    }

    [Fact]
    public async Task Una_fila_de_otro_tenant_no_se_modifica()
    {
        await using var context = ContextFor(TenantA);
        var foreign = NewRecord(TenantB);
        context.Parties.Attach(foreign);
        foreign.LegalName = "Renombrada desde A";

        var act = () => context.SaveChangesAsync();

        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("*otro tenant*");
    }

    [Fact]
    public void Una_fila_nueva_con_el_dueno_de_otro_tenant_se_rechaza()
    {
        using var context = ContextFor(TenantA);
        context.Parties.Add(NewRecord(TenantB));

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*otro tenant*");
    }

    [Fact]
    public void Un_asiento_de_auditoria_no_se_modifica()
    {
        using var context = ContextFor(TenantA);
        var entry = new AuditEntryRecord { Id = Guid.NewGuid(), TenantId = TenantA, Action = "party.suspended", ActorId = "prueba" };
        context.AuditEntries.Attach(entry);
        entry.Reason = "reescrito";

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*solo inserción*");
    }

    [Fact]
    public void Un_asiento_de_auditoria_no_se_borra()
    {
        using var context = ContextFor(TenantA);
        var entry = new AuditEntryRecord { Id = Guid.NewGuid(), TenantId = TenantA, Action = "party.archived", ActorId = "prueba" };
        context.AuditEntries.Attach(entry);
        context.AuditEntries.Remove(entry);

        var act = () => context.SaveChanges();

        act.Should().Throw<InvalidOperationException>().WithMessage("*solo inserción*");
    }

    [Fact]
    public void El_registro_de_auditoria_sella_el_instante_al_milisegundo_y_no_toca_otras_filas()
    {
        using var context = ContextFor(TenantA);
        var clock = new FixedClock(new DateTimeOffset(2026, 12, 16, 10, 30, 15, 123, TimeSpan.Zero).AddTicks(4567));
        var trail = new SqlServerAuditTrail(context, clock);

        trail.Append(new AuditEntry("party.suspended", Guid.NewGuid(), null, "rosa.medina", "Impago") { CorrelationId = "4bf92f3577b34da6a3ce929d0e0e4736" });

        var added = context.ChangeTracker.Entries<AuditEntryRecord>().Should().ContainSingle().Subject;
        added.State.Should().Be(EntityState.Added);
        added.Entity.Reason.Should().Be("Impago");
        added.Entity.CorrelationId.Should().Be("4bf92f3577b34da6a3ce929d0e0e4736");
        added.Entity.OccurredAt.Should().Be(new DateTimeOffset(2026, 12, 16, 10, 30, 15, 123, TimeSpan.Zero));
        context.ChangeTracker.Entries().Should().HaveCount(1);
    }

    private sealed class FixedTenant(Guid? tenant) : ITenantContext
    {
        public Guid? TenantId => tenant;
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}

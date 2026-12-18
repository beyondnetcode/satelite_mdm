using Doukast.Tenancy.Projection;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common;
using Mdm.Infrastructure.Persistence.Configurations;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Contexto de EF Core de <c>mdm-api</c>: esquema <c>mdm</c> (MDM-001 D1). Es una frontera de
/// persistencia: el dominio nunca ve estos tipos.
///
/// <para><b>Aislamiento por tenant (ADR-0010, capa 1).</b> Toda consulta lleva un filtro global por el
/// tenant de la petición (<see cref="ITenantContext"/>, el <c>tenant_id</c> del portador de UMS). Sin
/// tenant el filtro compara con <see cref="Guid.Empty"/>, que ninguna fila tiene: falla cerrado, nunca
/// devuelve las filas de todos. Al guardar, las filas nuevas se sellan con ese tenant y una fila de otro
/// tenant no se puede modificar.</para>
///
/// <para><b>Acotamiento opcional por sede.</b> Si la petición selecciona una sede (<see cref="IBranchContext"/>),
/// un segundo filtro con nombre (<see cref="BranchFilter"/>) se suma al de tenant en las tablas que tienen sede:
/// <c>TenantBranches</c> (la sede misma), <c>BranchLifecycleEntries</c> y los asientos de <c>AuditEntries</c>
/// con <c>BranchId</c>. Sin sede el filtro no restringe nada; nunca amplía lo que deja ver el de tenant. La
/// organización (<c>Tenants</c>) es de nivel tenant y no lo lleva. Al guardar, con sede seleccionada, no se
/// modifica ni se borra la fila de otra sede.</para>
///
/// <para><b>Proyección del tenant de SSM (D-033).</b> Las tablas <c>tenant</c> y <c>tenant_inbox</c> las escribe solo el
/// consumidor de <c>ssm.tenant.estado</c>, que trabaja sin tenant de petición. Una petición con tenant no las puede modificar.
/// <c>Tenants.TenantId</c> es clave foránea a <c>tenant.SsmTenantParentId</c>.</para>
///
/// <para><b>Auditoría de solo inserción (ADR-0016).</b> Un asiento de <c>AuditEntries</c> o de
/// <c>BranchLifecycleEntries</c> solo se inserta: modificarlo o borrarlo lanza antes de llegar al motor.</para>
/// </summary>
public sealed class MdmDbContext : DbContext
{
    /// <summary>Esquema de todas las tablas, incluida la historia de migraciones.</summary>
    public const string Schema = "mdm";

    /// <summary>
    /// Intercalación fijada por columna (<c>Code</c>, <c>Name</c>, <c>CompanyReference</c>) y no
    /// heredada de la instancia: el default de una instancia Linux y el de una Windows no
    /// coinciden, y la unicidad depende de ella. Va en la columna y no en el modelo porque EF Core
    /// no emite <c>COLLATE</c> en las columnas que igualan la intercalación del modelo.
    /// </summary>
    public const string Collation = "Latin1_General_100_CI_AS";

    /// <summary>Nombre del filtro global por tenant (ADR-0010, capa 1), presente en toda tabla.</summary>
    public const string TenantFilter = "Tenant";

    /// <summary>
    /// Nombre del filtro opcional por sede. El repositorio del agregado lo ignora —y solo él— para cargar la
    /// organización con todas sus sedes: sus invariantes se evalúan sobre el conjunto completo.
    /// </summary>
    public const string BranchFilter = "Branch";

    private readonly ITenantContext? _tenantContext;
    private readonly IBranchContext? _branchContext;

    /// <summary>Sin contexto de tenant: el filtro no deja ver ninguna fila y no se puede guardar (diseño y modelo).</summary>
    public MdmDbContext(DbContextOptions<MdmDbContext> options)
        : base(options)
    {
    }

    /// <summary>Con el tenant de la petición: el constructor que usa la inyección de dependencias.</summary>
    public MdmDbContext(DbContextOptions<MdmDbContext> options, ITenantContext tenantContext)
        : base(options)
    {
        _tenantContext = tenantContext;
    }

    /// <summary>Con el tenant y la sede seleccionada (opcional) de la petición.</summary>
    public MdmDbContext(DbContextOptions<MdmDbContext> options, ITenantContext tenantContext, IBranchContext branchContext)
        : base(options)
    {
        _tenantContext = tenantContext;
        _branchContext = branchContext;
    }

    public DbSet<TenantRecord> Tenants => Set<TenantRecord>();

    public DbSet<TenantBranchRecord> TenantBranches => Set<TenantBranchRecord>();

    public DbSet<BranchLifecycleEntryRecord> BranchLifecycleEntries => Set<BranchLifecycleEntryRecord>();

    public DbSet<AuditEntryRecord> AuditEntries => Set<AuditEntryRecord>();

    /// <summary>
    /// Tenant de la petición para el filtro global; <see cref="Guid.Empty"/> si no hay. EF lo evalúa por
    /// consulta y por instancia del contexto, como parámetro.
    /// </summary>
    internal Guid CurrentTenantId => _tenantContext?.TenantId ?? Guid.Empty;

    /// <summary>
    /// Sede seleccionada para el filtro por sede; <c>null</c> si la petición no acota (o no hay contexto de
    /// sede). Como el tenant, EF la evalúa por consulta y por instancia, como parámetro.
    /// </summary>
    internal Guid? CurrentBranchId => _branchContext?.SelectedBranchId;

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        GuardTenantAndAppendOnly();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        GuardTenantAndAppendOnly();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        ArgumentNullException.ThrowIfNull(modelBuilder);
        modelBuilder.HasDefaultSchema(Schema);
        modelBuilder.ApplyConfiguration(new TenantConfiguration());
        modelBuilder.ApplyConfiguration(new TenantBranchConfiguration());
        modelBuilder.ApplyConfiguration(new BranchLifecycleEntryConfiguration());
        modelBuilder.ApplyConfiguration(new AuditEntryConfiguration());
        modelBuilder.ApplyTenantProjection(Schema);

        // D-033: la organización solo existe para un tenant que la suite conoce. Sin borrado en cascada: SSM nunca
        // borra un tenant, lo cancela.
        modelBuilder.Entity<TenantRecord>()
            .HasOne<TenantProjection>()
            .WithMany()
            .HasForeignKey(t => t.TenantId)
            .HasPrincipalKey(p => p.SsmTenantParentId)
            .HasConstraintName("FK_Tenants_tenant_TenantId")
            .OnDelete(DeleteBehavior.NoAction);

        // ADR-0010 capa 1: el mismo filtro en toda tabla, por la columna propia o por la organización.
        modelBuilder.Entity<TenantRecord>().HasQueryFilter(TenantFilter, t => t.TenantId == CurrentTenantId);
        modelBuilder.Entity<TenantBranchRecord>().HasQueryFilter(TenantFilter, b => b.Tenant!.TenantId == CurrentTenantId);
        modelBuilder.Entity<BranchLifecycleEntryRecord>().HasQueryFilter(TenantFilter, e => Tenants.Any(t => t.Id == e.TenantId));
        modelBuilder.Entity<AuditEntryRecord>().HasQueryFilter(TenantFilter, a => a.TenantId == CurrentTenantId);

        // Sede opcional: se suma al de tenant (AND) donde los datos tienen sede. Sin sede seleccionada, pasa todo.
        // La auditoría sin BranchId es de nivel organización y sigue visible.
        modelBuilder.Entity<TenantBranchRecord>().HasQueryFilter(BranchFilter, b => CurrentBranchId == null || b.Id == CurrentBranchId);
        modelBuilder.Entity<BranchLifecycleEntryRecord>().HasQueryFilter(BranchFilter, e => CurrentBranchId == null || e.BranchId == CurrentBranchId);
        modelBuilder.Entity<AuditEntryRecord>().HasQueryFilter(BranchFilter, a => CurrentBranchId == null || a.BranchId == null || a.BranchId == CurrentBranchId);
    }

    /// <summary>
    /// Sella el tenant en lo nuevo, impide escribir en filas de otro tenant, impide modificar o borrar otra sede
    /// que la seleccionada y rechaza modificar o borrar asientos de auditoría. Sin tenant no se guarda nada
    /// (falla cerrado).
    /// </summary>
    private void GuardTenantAndAppendOnly()
    {
        var tenant = CurrentTenantId;
        var branch = CurrentBranchId;
        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.State is EntityState.Unchanged or EntityState.Detached || IsProjectionWrite(entry.Entity, tenant))
            {
                continue;
            }

            if (entry.Entity is AuditEntryRecord or BranchLifecycleEntryRecord && entry.State != EntityState.Added)
            {
                throw new InvalidOperationException("La pista de auditoría es de solo inserción: no se modifica ni se borra.");
            }

            if (tenant == Guid.Empty)
            {
                throw new InvalidOperationException("No hay tenant en la petición: no se escribe en el maestro.");
            }

            StampOrReject(entry, tenant, branch);
        }
    }

    /// <summary>Sella el tenant de una fila nueva o comprueba el de una existente, y que la sede sea la seleccionada.</summary>
    private static void StampOrReject(Microsoft.EntityFrameworkCore.ChangeTracking.EntityEntry entry, Guid tenant, Guid? branch)
    {
        switch (entry.Entity)
        {
            case TenantRecord record:
                record.TenantId = Stamp(entry.State, record.TenantId, tenant);
                break;
            case AuditEntryRecord audit:
                audit.TenantId = Stamp(entry.State, audit.TenantId, tenant);
                break;
            case TenantBranchRecord branchRecord when entry.State != EntityState.Added && branch is { } selected && branchRecord.Id != selected:
                // Defensa en profundidad: la aplicación ya responde 404 a una mutación sobre otra sede.
                throw new InvalidOperationException("La sede no es la seleccionada en la petición: no se escribe.");
            default:
                break;
        }
    }

    /// <summary>
    /// ¿Es una fila de la proyección del tenant? Solo el consumidor, que no tiene tenant de petición, la escribe (D-033):
    /// con tenant de petición se rechaza.
    /// </summary>
    private static bool IsProjectionWrite(object entity, Guid tenant)
    {
        if (entity is not (TenantProjection or ProcessedTenantMessage))
        {
            return false;
        }

        if (tenant != Guid.Empty)
        {
            throw new InvalidOperationException("La proyección del tenant solo la escribe el consumidor de SSM.");
        }

        return true;
    }

    /// <summary>Lo nuevo toma el tenant de la petición; lo existente debe ser ya de ese tenant.</summary>
    private static Guid Stamp(EntityState state, Guid current, Guid tenant)
    {
        if (state == EntityState.Added && current == Guid.Empty)
        {
            return tenant;
        }

        return current == tenant
            ? current
            : throw new InvalidOperationException("La fila pertenece a otro tenant: no se escribe.");
    }
}

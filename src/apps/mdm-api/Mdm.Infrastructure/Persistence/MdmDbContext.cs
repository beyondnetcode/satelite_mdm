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

    private readonly ITenantContext? _tenantContext;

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

    public DbSet<TenantRecord> Tenants => Set<TenantRecord>();

    public DbSet<TenantBranchRecord> TenantBranches => Set<TenantBranchRecord>();

    public DbSet<BranchLifecycleEntryRecord> BranchLifecycleEntries => Set<BranchLifecycleEntryRecord>();

    public DbSet<AuditEntryRecord> AuditEntries => Set<AuditEntryRecord>();

    /// <summary>
    /// Tenant de la petición para el filtro global; <see cref="Guid.Empty"/> si no hay. EF lo evalúa por
    /// consulta y por instancia del contexto, como parámetro.
    /// </summary>
    internal Guid CurrentTenantId => _tenantContext?.TenantId ?? Guid.Empty;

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

        // ADR-0010 capa 1: el mismo filtro en toda tabla, por la columna propia o por la organización.
        modelBuilder.Entity<TenantRecord>().HasQueryFilter(t => t.OwnerTenantId == CurrentTenantId);
        modelBuilder.Entity<TenantBranchRecord>().HasQueryFilter(b => b.Tenant!.OwnerTenantId == CurrentTenantId);
        modelBuilder.Entity<BranchLifecycleEntryRecord>().HasQueryFilter(e => Tenants.Any(t => t.Id == e.TenantId));
        modelBuilder.Entity<AuditEntryRecord>().HasQueryFilter(a => a.OwnerTenantId == CurrentTenantId);
    }

    /// <summary>
    /// Sella el tenant en lo nuevo, impide escribir en filas de otro tenant y rechaza modificar o borrar
    /// asientos de auditoría. Sin tenant no se guarda nada (falla cerrado).
    /// </summary>
    private void GuardTenantAndAppendOnly()
    {
        var tenant = CurrentTenantId;
        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.State is EntityState.Unchanged or EntityState.Detached)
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

            switch (entry.Entity)
            {
                case TenantRecord record:
                    record.OwnerTenantId = Stamp(entry.State, record.OwnerTenantId, tenant);
                    break;
                case AuditEntryRecord audit:
                    audit.OwnerTenantId = Stamp(entry.State, audit.OwnerTenantId, tenant);
                    break;
                default:
                    break;
            }
        }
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

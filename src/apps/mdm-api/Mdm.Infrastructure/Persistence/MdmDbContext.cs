using Doukast.Tenancy.Projection;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence.Configurations;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Contexto de EF Core de <c>mdm-api</c>: esquema <c>mdm</c> (MDM-001 D1) y <c>mdm_geo</c> (MD-MDM-003). Es una frontera de
/// persistencia: el dominio nunca ve estos tipos.
///
/// <para><b>Aislamiento por tenant (ADR-0010, capa 1).</b> Toda consulta lleva un filtro global por el
/// tenant de la petición (<see cref="ITenantContext"/>, el <c>tenant_id</c> del portador de UMS). Sin
/// tenant el filtro compara con <see cref="Guid.Empty"/>, que ninguna fila tiene: falla cerrado, nunca
/// devuelve las filas de todos. Al guardar, las filas nuevas se sellan con ese tenant y una fila de otro
/// tenant no se puede modificar.</para>
///
/// <para><b>Sin filtro por sede.</b> El tenant es el único segmentador: las sedes son datos maestros del tenant y
/// no acotan las consultas (decisión del propietario 2026-12-18, deja sin efecto D-058).</para>
///
/// <para><b>Proyección del tenant de SSM (D-033).</b> Las tablas <c>tenant</c> y <c>tenant_inbox</c> las escribe solo el
/// consumidor de <c>ssm.tenant.state</c>, que trabaja sin tenant de petición. Una petición con tenant no las puede modificar.
/// <c>Tenants.TenantId</c> es clave foránea a <c>tenant.SsmTenantParentId</c>.</para>
///
/// <para><b>Datos de la plataforma (D-069).</b> Las filas <see cref="IPlatformRecord"/> (monedas, países, lugares,
/// configuración regional y unidades) son iguales para todos los tenants y no llevan filtro. Las protege la autorización: leerlas pide
/// su scope y cambiarlas, además, ser el tenant interno. El proceso que aplica una importación aprobada no tiene petición: declara
/// que escribe datos de la plataforma con <see cref="EnablePlatformWrites"/>, y sigue sin poder tocar los de un tenant.</para>
///
/// <para><b>Eventos (D-077).</b> Guardar un lugar o una ubicación añade su estado al outbox en la misma transacción
/// (<see cref="OutboxCapture"/>): ningún camino de escritura puede olvidarlo.</para>
///
/// <para><b>Auditoría de solo inserción (ADR-0016).</b> Un asiento de <c>AuditEntries</c> o de
/// <c>BranchLifecycleEntries</c> solo se inserta: modificarlo o borrarlo lanza antes de llegar al motor. La única excepción
/// es la bitácora de las sedes de un tenant cuyos datos pide borrar SSM (<see cref="SqlServerTenantDataEraser"/>); los
/// asientos de <c>AuditEntries</c> se conservan también entonces.</para>
/// </summary>
public sealed class MdmDbContext : DbContext
{
    /// <summary>Esquema del maestro, incluida la historia de migraciones.</summary>
    public const string Schema = "mdm";

    /// <summary>Esquema del contexto de geografía (MD-MDM-003).</summary>
    public const string GeographySchema = "mdm_geo";

    /// <summary>Esquema de la configuración regional por país y las monedas (D-070): sin claves foráneas hacia geografía.</summary>
    public const string RegionalSchema = "mdm_regional";

    /// <summary>
    /// Intercalación fijada por columna (<c>Code</c>, <c>Name</c>, <c>CompanyReference</c>) y no
    /// heredada de la instancia: el default de una instancia Linux y el de una Windows no
    /// coinciden, y la unicidad depende de ella. Va en la columna y no en el modelo porque EF Core
    /// no emite <c>COLLATE</c> en las columnas que igualan la intercalación del modelo.
    /// </summary>
    public const string Collation = "Latin1_General_100_CI_AS";

    /// <summary>Nombre del filtro global por tenant (ADR-0010, capa 1), presente en toda tabla que no es de la plataforma.</summary>
    public const string TenantFilter = "Tenant";

    private readonly ITenantContext? _tenantContext;
    private bool _writesPlatform;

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

    public DbSet<CurrencyRecord> Currencies => Set<CurrencyRecord>();

    public DbSet<CountryRecord> Countries => Set<CountryRecord>();

    public DbSet<GeoPlaceRecord> GeoPlaces => Set<GeoPlaceRecord>();

    public DbSet<GeoPlaceNameRecord> GeoPlaceNames => Set<GeoPlaceNameRecord>();

    public DbSet<OfficialCodeRecord> OfficialCodes => Set<OfficialCodeRecord>();

    public DbSet<CodeSchemeRecord> CodeSchemes => Set<CodeSchemeRecord>();

    public DbSet<SourceLicenseRecord> SourceLicenses => Set<SourceLicenseRecord>();

    public DbSet<CountryTerritorialSchemaRecord> CountryTerritorialSchemas => Set<CountryTerritorialSchemaRecord>();

    public DbSet<CountryTerritorialLevelRecord> CountryTerritorialLevels => Set<CountryTerritorialLevelRecord>();

    public DbSet<AddressFormatRecord> AddressFormats => Set<AddressFormatRecord>();

    public DbSet<CountrySettingsRecord> CountrySettings => Set<CountrySettingsRecord>();

    public DbSet<UnitOfMeasureRecord> UnitsOfMeasure => Set<UnitOfMeasureRecord>();

    public DbSet<PartyRecord> Parties => Set<PartyRecord>();

    public DbSet<TenantCompanyRecord> TenantCompanies => Set<TenantCompanyRecord>();

    public DbSet<PartyIdentifierRecord> PartyIdentifiers => Set<PartyIdentifierRecord>();

    public DbSet<PartyRoleRecord> PartyRoles => Set<PartyRoleRecord>();

    public DbSet<PartyClassificationRecord> PartyClassifications => Set<PartyClassificationRecord>();

    public DbSet<EstablishmentRecord> Establishments => Set<EstablishmentRecord>();

    public DbSet<EstablishmentPurposeRecord> EstablishmentPurposes => Set<EstablishmentPurposeRecord>();

    public DbSet<IdentifierSchemeRecord> IdentifierSchemes => Set<IdentifierSchemeRecord>();

    public DbSet<PartyRoleTypeRecord> PartyRoleTypes => Set<PartyRoleTypeRecord>();

    public DbSet<PartyClassificationSchemeRecord> PartyClassificationSchemes => Set<PartyClassificationSchemeRecord>();

    public DbSet<EstablishmentKindRecord> EstablishmentKinds => Set<EstablishmentKindRecord>();

    public DbSet<LocationRecord> Locations => Set<LocationRecord>();

    public DbSet<LocationIdentifierRecord> LocationIdentifiers => Set<LocationIdentifierRecord>();

    public DbSet<LocationTypeRecord> LocationTypes => Set<LocationTypeRecord>();

    public DbSet<ImportBatchRecord> ImportBatches => Set<ImportBatchRecord>();

    public DbSet<ImportFileRecord> ImportFiles => Set<ImportFileRecord>();

    public DbSet<ImportDiffRecord> ImportDiffs => Set<ImportDiffRecord>();

    public DbSet<SuccessionRecord> Successions => Set<SuccessionRecord>();

    public DbSet<SuccessionParticipantRecord> SuccessionParticipants => Set<SuccessionParticipantRecord>();

    public DbSet<SuccessionAddressReviewRecord> SuccessionAddressReviews => Set<SuccessionAddressReviewRecord>();

    public DbSet<PostalZoneRecord> PostalZones => Set<PostalZoneRecord>();

    public DbSet<OutboxMessageRecord> OutboxMessages => Set<OutboxMessageRecord>();

    /// <summary>
    /// Tenant de la petición para el filtro global; <see cref="Guid.Empty"/> si no hay. EF lo evalúa por
    /// consulta y por instancia del contexto, como parámetro.
    /// </summary>
    internal Guid CurrentTenantId => _tenantContext?.TenantId ?? Guid.Empty;

    /// <summary>Deja escribir las filas <see cref="IPlatformRecord"/> sin tenant de petición: solo para los procesos de fondo de la plataforma.</summary>
    internal void EnablePlatformWrites() => _writesPlatform = true;

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        GuardTenantAndAppendOnly();
        OutboxCapture.Append(this);
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        GuardTenantAndAppendOnly();
        OutboxCapture.Append(this);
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
        modelBuilder.ApplyConfiguration(new CurrencyConfiguration());
        modelBuilder.ApplyConfiguration(new CountryConfiguration());
        modelBuilder.ApplyConfiguration<CountrySettingsRecord>(new CountrySettingsConfiguration());
        modelBuilder.ApplyConfiguration<CountrySettingsCurrencyRecord>(new CountrySettingsConfiguration());
        modelBuilder.ApplyConfiguration<CountrySettingsTimeZoneRecord>(new CountrySettingsConfiguration());
        modelBuilder.ApplyConfiguration(new UnitOfMeasureConfiguration());
        modelBuilder.ApplyTenantProjection(Schema);
        ConfigureGeography(modelBuilder);
        ConfigureLocations(modelBuilder);
        ConfigureParties(modelBuilder);
        modelBuilder.ApplyConfiguration(new OutboxMessageConfiguration());

        // D-033: la organización solo existe para un tenant que la suite conoce. Sin borrado en cascada: la proyección
        // de un tenant eliminado se queda con estado DELETED, y sus datos los borra SqlServerTenantDataEraser.
        modelBuilder.Entity<TenantRecord>()
            .HasOne<TenantProjection>()
            .WithMany()
            .HasForeignKey(t => t.TenantId)
            .HasPrincipalKey(p => p.SsmTenantParentId)
            .HasConstraintName("FK_Tenants_tenant_TenantId")
            .OnDelete(DeleteBehavior.NoAction);

        // ADR-0010 capa 1: el mismo filtro en toda tabla con datos de un tenant, por la columna propia o por la organización.
        modelBuilder.Entity<TenantRecord>().HasQueryFilter(TenantFilter, t => t.TenantId == CurrentTenantId);
        modelBuilder.Entity<TenantBranchRecord>().HasQueryFilter(TenantFilter, b => b.Tenant!.TenantId == CurrentTenantId);
        modelBuilder.Entity<BranchLifecycleEntryRecord>().HasQueryFilter(TenantFilter, e => Tenants.Any(t => t.Id == e.TenantId));
        modelBuilder.Entity<AuditEntryRecord>().HasQueryFilter(TenantFilter, a => a.TenantId == CurrentTenantId);
        modelBuilder.Entity<OutboxMessageRecord>().HasQueryFilter(TenantFilter, m => m.TenantId == CurrentTenantId);
    }

    /// <summary>Lugares, nombres, códigos y escaleras de cada país (D-075): de la plataforma, sin tenant.</summary>
    private void ConfigureGeography(ModelBuilder modelBuilder)
    {
        var places = new GeoPlaceConfiguration();
        modelBuilder.ApplyConfiguration<GeoPlaceRecord>(places);
        modelBuilder.ApplyConfiguration<TradeLocationFunctionRecord>(places);
        modelBuilder.ApplyConfiguration<GeoPlaceNameRecord>(places);
        modelBuilder.ApplyConfiguration<OfficialCodeRecord>(places);
        var catalogs = new GeographyCatalogConfiguration();
        modelBuilder.ApplyConfiguration<CodeSchemeRecord>(catalogs);
        modelBuilder.ApplyConfiguration<SourceLicenseRecord>(catalogs);
        var schemas = new TerritorialSchemaConfiguration();
        modelBuilder.ApplyConfiguration<CountryTerritorialSchemaRecord>(schemas);
        modelBuilder.ApplyConfiguration<CountryTerritorialLevelRecord>(schemas);
        var formats = new AddressFormatConfiguration();
        modelBuilder.ApplyConfiguration<AddressFormatRecord>(formats);
        modelBuilder.ApplyConfiguration<AddressFormatFieldRecord>(formats);
        var imports = new ImportConfiguration();
        modelBuilder.ApplyConfiguration<ImportBatchRecord>(imports);
        modelBuilder.ApplyConfiguration<ImportFileRecord>(imports);
        modelBuilder.ApplyConfiguration<ImportDiffRecord>(imports);
        var successions = new SuccessionConfiguration();
        modelBuilder.ApplyConfiguration<SuccessionRecord>(successions);
        modelBuilder.ApplyConfiguration<SuccessionParticipantRecord>(successions);
        modelBuilder.ApplyConfiguration<GeoPlaceSuccessorRecord>(successions);
        modelBuilder.ApplyConfiguration<SuccessionAddressReviewRecord>(successions);
        var zones = new PostalZoneConfiguration();
        modelBuilder.ApplyConfiguration<PostalZoneRecord>(zones);
        modelBuilder.ApplyConfiguration<PostalZonePlaceRecord>(zones);

        // Lo único de aquí que es de un tenant: lo que decide sobre sus direcciones.
        modelBuilder.Entity<SuccessionAddressReviewRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
    }

    /// <summary>Las ubicaciones (ADR-MDM-003), antes que Party: sus sedes las referencian. El catálogo de tipos es de la plataforma.</summary>
    private void ConfigureLocations(ModelBuilder modelBuilder)
    {
        var locations = new LocationConfiguration();
        modelBuilder.ApplyConfiguration<LocationTypeRecord>(locations);
        modelBuilder.ApplyConfiguration<LocationRecord>(locations);
        modelBuilder.ApplyConfiguration<LocationIdentifierRecord>(locations);
        modelBuilder.Entity<LocationRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
        modelBuilder.Entity<LocationIdentifierRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
    }

    /// <summary>El agregado Party (D-074): cada tabla lleva su tenant y el mismo filtro; sus catálogos son de la plataforma.</summary>
    private void ConfigureParties(ModelBuilder modelBuilder)
    {
        // Los catálogos primero: las claves foráneas de Party apuntan a su código.
        var catalogs = new PartyCatalogConfiguration();
        modelBuilder.ApplyConfiguration<IdentifierSchemeRecord>(catalogs);
        modelBuilder.ApplyConfiguration<PartyRoleTypeRecord>(catalogs);
        modelBuilder.ApplyConfiguration<PartyClassificationSchemeRecord>(catalogs);
        modelBuilder.ApplyConfiguration<PartyClassificationValueRecord>(catalogs);
        modelBuilder.ApplyConfiguration<EstablishmentKindRecord>(catalogs);

        var parties = new PartyConfiguration();
        modelBuilder.ApplyConfiguration<PartyRecord>(parties);
        modelBuilder.ApplyConfiguration<PartyIdentifierRecord>(parties);
        modelBuilder.ApplyConfiguration<PartyRoleRecord>(parties);
        modelBuilder.ApplyConfiguration<PartyClassificationRecord>(parties);
        modelBuilder.ApplyConfiguration<EstablishmentRecord>(parties);
        modelBuilder.ApplyConfiguration<EstablishmentPurposeRecord>(parties);
        modelBuilder.ApplyConfiguration(new TenantCompanyConfiguration());

        modelBuilder.Entity<PartyRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
        modelBuilder.Entity<TenantCompanyRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
        modelBuilder.Entity<PartyIdentifierRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
        modelBuilder.Entity<PartyRoleRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
        modelBuilder.Entity<PartyClassificationRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
        modelBuilder.Entity<EstablishmentRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
        modelBuilder.Entity<EstablishmentPurposeRecord>().HasQueryFilter(TenantFilter, x => x.TenantId == CurrentTenantId);
    }

    /// <summary>
    /// Sella el tenant en lo nuevo, impide escribir en filas de otro tenant y rechaza modificar o borrar asientos
    /// de auditoría. Sin tenant no se guarda nada
    /// (falla cerrado).
    /// </summary>
    private void GuardTenantAndAppendOnly()
    {
        var tenant = CurrentTenantId;
        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.State is EntityState.Unchanged or EntityState.Detached || IsProjectionWrite(entry.Entity, tenant) || IsPlatformWork(entry.Entity))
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

            StampOrReject(entry, tenant);
        }
    }

    /// <summary>Un mensaje del outbox, que acompaña a lo que se guarda, o una fila de la plataforma que escribe un proceso de fondo.</summary>
    private bool IsPlatformWork(object entity) => entity is OutboxMessageRecord || (_writesPlatform && entity is IPlatformRecord);

    /// <summary>Sella el tenant de una fila nueva o comprueba el de una existente.</summary>
    private static void StampOrReject(Microsoft.EntityFrameworkCore.ChangeTracking.EntityEntry entry, Guid tenant)
    {
        switch (entry.Entity)
        {
            case TenantRecord record:
                record.TenantId = Stamp(entry.State, record.TenantId, tenant);
                break;
            case AuditEntryRecord audit:
                audit.TenantId = Stamp(entry.State, audit.TenantId, tenant);
                break;
            case ITenantOwnedRecord owned when owned.TenantId != tenant:
                // El tenant de Party es parte de sus claves: lo fija el repositorio al crearla y aquí solo se comprueba.
                throw new InvalidOperationException("La fila pertenece a otro tenant: no se escribe.");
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
        if (entity is not (TenantProjection or TenantRegion or ProcessedTenantMessage))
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

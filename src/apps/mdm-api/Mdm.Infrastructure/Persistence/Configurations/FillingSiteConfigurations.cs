using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using DomainCode = Mdm.Domain.Kernel.ValueObjects.Code;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>
/// Lugares y zonas de llenado (D-118). Las claves foráneas llevan el tenant y la Party: la sede es de la misma, y la ubicación, del mismo
/// tenant.
/// </summary>
internal sealed class FillingSiteConfiguration :
    IEntityTypeConfiguration<FillingSiteKindRecord>,
    IEntityTypeConfiguration<FillingSiteRecord>,
    IEntityTypeConfiguration<FillingZoneRecord>
{
    private static readonly string Capacity = $"[MaxSimultaneousContainers] IS NULL OR [MaxSimultaneousContainers] BETWEEN 1 AND {FillingSiteData.MaxCapacity}";

    public void Configure(EntityTypeBuilder<FillingSiteKindRecord> builder) => PartyCatalogConfiguration.ConfigureCatalog(builder, "FillingSiteKinds");

    public void Configure(EntityTypeBuilder<FillingSiteRecord> builder)
    {
        PartyConfiguration.ConfigurePart(builder, "FillingSites", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
        ConfigureChecks(builder);
        ConfigureColumns(builder);
        builder.HasAlternateKey(x => new { x.TenantId, x.Id }).HasName("AK_FillingSites_TenantId_Id");
        // INV-PTY-21: sin filtro por estado, el código de uno cerrado sigue ocupado.
        builder.HasIndex(x => new { x.PartyId, x.Code }).IsUnique().HasDatabaseName("UX_FillingSites_PartyId_Code");
        builder.HasIndex(x => new { x.TenantId, x.Code, x.Id }).HasDatabaseName("IX_FillingSites_TenantId_Code");
        builder.HasOne<EstablishmentRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.PartyId, x.EstablishmentId })
            .HasPrincipalKey(e => new { e.TenantId, e.PartyId, e.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_FillingSites_EstablishmentId");
        builder.HasIndex(x => new { x.TenantId, x.PartyId, x.EstablishmentId }).HasDatabaseName("IX_FillingSites_TenantId_EstablishmentId");
        builder.HasOne<FillingSiteKindRecord>().WithMany()
            .HasForeignKey(x => x.KindCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_FillingSites_KindCode");
        builder.HasIndex(x => x.KindCode).HasDatabaseName("IX_FillingSites_KindCode");
        builder.HasOne<LocationRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.LocationId })
            .HasPrincipalKey(l => new { l.TenantId, l.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_FillingSites_LocationId");
        builder.HasIndex(x => new { x.TenantId, x.LocationId }).HasDatabaseName("IX_FillingSites_TenantId_LocationId");
        builder.HasMany(x => x.Zones).WithOne()
            .HasForeignKey(x => new { x.TenantId, x.FillingSiteId })
            .HasPrincipalKey(x => new { x.TenantId, x.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_FillingZones_FillingSiteId");
    }

    public void Configure(EntityTypeBuilder<FillingZoneRecord> builder)
    {
        builder.ToTable("FillingZones", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_FillingZones_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<FillingZoneStatus>()})");
            table.HasCheckConstraint("CK_FillingZones_Capacity", Capacity);
        });
        builder.HasKey(x => x.Id).HasName("PK_FillingZones");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(FillingZoneCode.MaxLength).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Observations).HasMaxLength(FillingSiteData.MaxObservations);
        // INV-PTY-25.
        builder.HasIndex(x => new { x.FillingSiteId, x.Code }).IsUnique().HasDatabaseName("UX_FillingZones_FillingSiteId_Code");
        builder.HasIndex(x => new { x.TenantId, x.FillingSiteId }).HasDatabaseName("IX_FillingZones_TenantId_FillingSiteId");
    }

    private static void ConfigureChecks(EntityTypeBuilder<FillingSiteRecord> builder) => builder.ToTable(table =>
    {
        table.HasCheckConstraint("CK_FillingSites_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<FillingSiteStatus>()})");
        table.HasCheckConstraint(
            "CK_FillingSites_Closure",
            $"([StatusId] <> {FillingSiteStatus.Closed.Id} AND [ClosedAt] IS NULL AND [ClosedBy] IS NULL)"
            + $" OR ([StatusId] = {FillingSiteStatus.Closed.Id} AND [ClosedAt] IS NOT NULL AND [ClosedBy] IS NOT NULL)");
        table.HasCheckConstraint("CK_FillingSites_Capacity", Capacity);
        // INV-PTY-24: los dos ejes o ninguno, y radio solo con punto.
        table.HasCheckConstraint(
            "CK_FillingSites_Point",
            "([Latitude] IS NULL AND [Longitude] IS NULL AND [GeofenceRadiusMeters] IS NULL)"
            + " OR ([Latitude] IS NOT NULL AND [Longitude] IS NOT NULL AND [Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180"
            + $" AND ([GeofenceRadiusMeters] IS NULL OR [GeofenceRadiusMeters] BETWEEN {FillingPoint.MinRadius} AND {FillingPoint.MaxRadius}))");
    });

    private static void ConfigureColumns(EntityTypeBuilder<FillingSiteRecord> builder)
    {
        builder.Property(x => x.Code).HasMaxLength(DomainCode.MaxLength).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.KindCode));
        builder.Property(x => x.Latitude).HasPrecision(9, 6);
        builder.Property(x => x.Longitude).HasPrecision(9, 6);
        builder.Property(x => x.AccessReference).HasMaxLength(FillingSiteData.MaxAccessReference);
        builder.Property(x => x.ScheduleNotes).HasMaxLength(FillingSiteData.MaxScheduleNotes);
        builder.Property(x => x.Observations).HasMaxLength(FillingSiteData.MaxObservations);
        builder.Property(x => x.ClosedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.ClosedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.CreatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.CreatedBy).HasMaxLength(AuditColumns.ActorLength).IsRequired();
        builder.Property(x => x.UpdatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.UpdatedBy).HasMaxLength(AuditColumns.ActorLength);
    }
}

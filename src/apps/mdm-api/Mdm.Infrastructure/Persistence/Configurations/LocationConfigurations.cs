using Doukast.Tenancy.Projection;
using Mdm.Domain.Locations;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using DomainCode = Mdm.Domain.Kernel.ValueObjects.Code;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>
/// Esquema físico de las ubicaciones (ADR-MDM-003). Las claves foráneas compuestas impiden apuntar a la ubicación de otro tenant.
/// </summary>
internal sealed class LocationConfiguration :
    IEntityTypeConfiguration<LocationTypeRecord>,
    IEntityTypeConfiguration<LocationRecord>,
    IEntityTypeConfiguration<LocationIdentifierRecord>
{
    public const string UniqueCode = "UX_Locations_TenantId_Code";
    public const string UniqueIdentifier = "UX_LocationIdentifiers_TenantId_Key";

    public void Configure(EntityTypeBuilder<LocationTypeRecord> builder)
    {
        builder.ToTable("LocationTypes", MdmDbContext.Schema, t => t.HasCheckConstraint("CK_LocationTypes_Version", "[Version] >= 1"));
        builder.HasKey(x => x.Code).HasName("PK_LocationTypes");
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.Code));
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
    }

    public void Configure(EntityTypeBuilder<LocationRecord> builder)
    {
        builder.ToTable("Locations", MdmDbContext.Schema, ConfigureChecks);
        builder.HasKey(x => x.Id).HasName("PK_Locations");
        builder.Property(x => x.Id).ValueGeneratedNever();
        // Principal de las claves foráneas compuestas: quien la usa solo puede ser del mismo tenant.
        builder.HasAlternateKey(x => new { x.TenantId, x.Id }).HasName("AK_Locations_TenantId_Id");
        builder.Property(x => x.Code).HasMaxLength(DomainCode.MaxLength).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.TypeCode));
        builder.Property(x => x.CountryCode).IsFixedCode(2);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.Property(x => x.AddressLine1).HasMaxLength(200);
        builder.Property(x => x.AddressLine2).HasMaxLength(200);
        builder.Property(x => x.LocalityText).HasMaxLength(100);
        builder.Property(x => x.AdministrativeAreaText).HasMaxLength(100);
        builder.Property(x => x.PostalCode).HasMaxLength(20);
        builder.Property(x => x.AddressReference).HasMaxLength(200);
        builder.Property(x => x.Latitude).HasPrecision(9, GeoPoint.Decimals);
        builder.Property(x => x.Longitude).HasPrecision(10, GeoPoint.Decimals);
        builder.Property(x => x.ElevationMeters).HasPrecision(6, 2);
        builder.Property(x => x.PointSourceCode!).IsNormalizedCode(20).IsRequired(false);
        builder.Property(x => x.PointCapturedAt).HasColumnType(AuditColumns.InstantType);
        builder.ConfigureAudit();
        ConfigureRelations(builder);
    }

    public void Configure(EntityTypeBuilder<LocationIdentifierRecord> builder)
    {
        builder.ToTable("LocationIdentifiers", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_LocationIdentifiers_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
            table.HasCheckConstraint(
                "CK_LocationIdentifiers_ExternalSystem",
                $"([Scheme] = '{LocationSchemes.Erp}' AND [ExternalSystemId] IS NOT NULL) OR ([Scheme] <> '{LocationSchemes.Erp}' AND [ExternalSystemId] IS NULL)");
        });
        builder.HasKey(x => x.Id).HasName("PK_LocationIdentifiers");
        builder.Property(x => x.Id).ValueGeneratedNever();
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.Scheme));
        builder.Property(x => x.Value).HasMaxLength(PartyConfiguration.CatalogCodeLength).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();
        // D6: único entre los que siguen abiertos. Para SQL Server dos sistemas de origen nulos son iguales, que es lo que hace falta.
        builder.HasIndex(x => new { x.TenantId, x.Scheme, x.Value, x.ExternalSystemId })
            .IsUnique().HasFilter("[ValidTo] IS NULL").HasDatabaseName(UniqueIdentifier);
        builder.HasIndex(x => new { x.TenantId, x.LocationId }).HasDatabaseName("IX_LocationIdentifiers_TenantId_LocationId");
    }

    private static void ConfigureChecks(TableBuilder<LocationRecord> table)
    {
        table.HasCheckConstraint("CK_Locations_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<LocationStatus>()})");
        table.HasCheckConstraint("CK_Locations_Version", "[Version] >= 1");
        table.HasCheckConstraint("CK_Locations_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
        table.HasCheckConstraint("CK_Locations_Parent", "[ParentLocationId] IS NULL OR [ParentLocationId] <> [Id]");
        // D2: al menos uno de los tres.
        table.HasCheckConstraint("CK_Locations_Position", "[GeoPlaceId] IS NOT NULL OR [AddressLine1] IS NOT NULL OR [Latitude] IS NOT NULL");
        table.HasCheckConstraint("CK_Locations_AddressText", "[GeoPlaceId] IS NULL OR ([LocalityText] IS NULL AND [AdministrativeAreaText] IS NULL)");
        table.HasCheckConstraint(
            "CK_Locations_Point",
            "([Latitude] IS NULL AND [Longitude] IS NULL AND [ElevationMeters] IS NULL AND [PointPrecisionId] IS NULL AND [PointSourceId] IS NULL AND [PointSourceCode] IS NULL AND [PointCapturedAt] IS NULL)"
            + " OR ([Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180 AND [Longitude] IS NOT NULL AND [PointCapturedAt] IS NOT NULL"
            + $" AND [PointPrecisionId] IS NOT NULL AND [PointPrecisionId] IN ({ReferenceColumns.IdsOf<GeoPrecision>()})"
            + $" AND [PointSourceId] IS NOT NULL AND [PointSourceId] IN ({ReferenceColumns.IdsOf<GeoPointSource>()})"
            // Uno geocodificado siempre dice de quién es (ADR-MDM-004 D4).
            + $" AND (([PointSourceId] = {GeoPointSource.Geocoded.Id} AND [PointSourceCode] IS NOT NULL) OR ([PointSourceId] <> {GeoPointSource.Geocoded.Id} AND [PointSourceCode] IS NULL)))");
    }

    private static void ConfigureRelations(EntityTypeBuilder<LocationRecord> builder)
    {
        builder.HasIndex(x => new { x.TenantId, x.Code }).IsUnique().HasDatabaseName(UniqueCode);
        // Los candidatos a duplicado: por lugar y por cercanía.
        builder.Property(x => x.PlacedAt).HasColumnType(AuditColumns.InstantType);
        builder.HasIndex(x => new { x.TenantId, x.GeoPlaceId }).HasDatabaseName("IX_Locations_TenantId_GeoPlaceId");
        builder.HasIndex(x => new { x.TenantId, x.Latitude, x.Longitude }).HasDatabaseName("IX_Locations_TenantId_Point");
        builder.HasOne<TenantProjection>().WithMany()
            .HasForeignKey(x => x.TenantId)
            .HasPrincipalKey(p => p.SsmTenantParentId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_Locations_tenant_TenantId");
        builder.HasOne<LocationTypeRecord>().WithMany()
            .HasForeignKey(x => x.TypeCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Locations_TypeCode");
        builder.HasIndex(x => x.TypeCode).HasDatabaseName("IX_Locations_TypeCode");
        builder.HasOne<GeoPlaceRecord>().WithMany()
            .HasForeignKey(x => x.GeoPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Locations_GeoPlaceId");
        builder.HasIndex(x => x.GeoPlaceId).HasDatabaseName("IX_Locations_GeoPlaceId");
        builder.HasOne<SourceLicenseRecord>().WithMany()
            .HasForeignKey(x => x.PointSourceCode).HasPrincipalKey(x => x.Code)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Locations_PointSourceCode");
        builder.HasIndex(x => x.PointSourceCode).HasDatabaseName("IX_Locations_PointSourceCode");
        builder.HasOne<LocationRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.ParentLocationId })
            .HasPrincipalKey(x => new { x.TenantId, x.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_Locations_ParentLocationId");
        builder.HasIndex(x => new { x.TenantId, x.ParentLocationId }).HasDatabaseName("IX_Locations_TenantId_ParentLocationId");
        builder.HasMany(x => x.Identifiers).WithOne()
            .HasForeignKey(x => new { x.TenantId, x.LocationId })
            .HasPrincipalKey(x => new { x.TenantId, x.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_LocationIdentifiers_LocationId");
    }
}

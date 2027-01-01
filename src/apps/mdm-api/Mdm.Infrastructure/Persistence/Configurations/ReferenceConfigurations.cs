using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mdm.Domain.Regional;
using Mdm.Infrastructure.Persistence.Records;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>Lo común de las tablas de referencia (MD-MDM-003 §5): códigos binarios, enumeraciones y versión.</summary>
internal static class ReferenceColumns
{
    /// <summary>Códigos ya normalizados: la comparación binaria hace exacta la unicidad (MD-MDM-003 §5).</summary>
    internal const string BinaryCollation = "Latin1_General_100_BIN2";

    internal static PropertyBuilder<string> IsFixedCode(this PropertyBuilder<string> property, int length) =>
        property.HasMaxLength(length).IsFixedLength().IsUnicode(false).UseCollation(BinaryCollation).IsRequired();

    internal static string IdsOf<T>()
        where T : DomainEnumeration =>
        string.Join(", ", DomainEnumeration.GetAll<T>().Select(e => e.Id).Order());
}

/// <summary>Esquema físico de <c>mdm_regional.Currencies</c> (D-068).</summary>
internal sealed class CurrencyConfiguration : IEntityTypeConfiguration<CurrencyRecord>
{
    public void Configure(EntityTypeBuilder<CurrencyRecord> builder)
    {
        builder.ToTable("Currencies", MdmDbContext.RegionalSchema, table =>
        {
            table.HasCheckConstraint("CK_Currencies_MinorUnits", "[MinorUnits] <= 4");
            table.HasCheckConstraint("CK_Currencies_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_Currencies");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).IsFixedCode(3);
        builder.HasAlternateKey(x => x.Code).HasName("AK_Currencies_Code");
        builder.Property(x => x.NumericCode).IsFixedCode(3);
        builder.HasIndex(x => x.NumericCode).IsUnique().HasDatabaseName("UX_Currencies_NumericCode");
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
    }
}

/// <summary>Esquema físico de <c>mdm_geo.Countries</c> (MD-MDM-003 §5.2).</summary>
internal sealed class CountryConfiguration : IEntityTypeConfiguration<CountryRecord>
{
    public void Configure(EntityTypeBuilder<CountryRecord> builder)
    {
        builder.ToTable("Countries", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_Countries_StatusId", "[StatusId] IN (1, 2, 3)");
            table.HasCheckConstraint("CK_Countries_Validity", "[ValidTo] IS NULL OR [ValidFrom] IS NULL OR [ValidTo] >= [ValidFrom]");
            table.HasCheckConstraint("CK_Countries_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_Countries");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Alpha2).IsFixedCode(2);
        builder.HasIndex(x => x.Alpha2).IsUnique().HasDatabaseName("UX_Countries_Alpha2");
        builder.Property(x => x.Alpha3).IsFixedCode(3);
        builder.HasIndex(x => x.Alpha3).IsUnique().HasDatabaseName("UX_Countries_Alpha3");
        builder.Property(x => x.NumericCode).IsFixedCode(3);
        builder.HasIndex(x => x.NumericCode).IsUnique().HasDatabaseName("UX_Countries_NumericCode");
        builder.Property(x => x.OfficialName).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.EnglishName).HasMaxLength(200).UseCollation(MdmDbContext.Collation);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();

        // El país es un lugar: comparten Id.
        builder.HasOne<GeoPlaceRecord>()
            .WithOne()
            .HasForeignKey<CountryRecord>(x => x.Id)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_Countries_Id");
    }
}

/// <summary>Esquema físico de <c>mdm_regional.CountrySettings</c> y sus dos listas (D-068).</summary>
internal sealed class CountrySettingsConfiguration :
    IEntityTypeConfiguration<CountrySettingsRecord>,
    IEntityTypeConfiguration<CountrySettingsCurrencyRecord>,
    IEntityTypeConfiguration<CountrySettingsTimeZoneRecord>
{
    public void Configure(EntityTypeBuilder<CountrySettingsRecord> builder)
    {
        builder.ToTable("CountrySettings", MdmDbContext.RegionalSchema, table =>
        {
            table.HasCheckConstraint("CK_CountrySettings_MeasurementSystemId", $"[MeasurementSystemId] IN ({ReferenceColumns.IdsOf<MeasurementSystem>()})");
            table.HasCheckConstraint("CK_CountrySettings_ClockCycleId", $"[ClockCycleId] IN ({ReferenceColumns.IdsOf<ClockCycle>()})");
            table.HasCheckConstraint("CK_CountrySettings_WeekStart", $"[WeekStart] IN ({string.Join(", ", RegionalSettings.WeekStarts)})");
            table.HasCheckConstraint("CK_CountrySettings_Version", "[Version] >= 1");
        });

        // La clave primaria es el país: un país tiene como mucho una configuración.
        builder.HasKey(x => x.CountryCode).HasName("PK_CountrySettings");
        builder.Property(x => x.CountryCode).IsFixedCode(CountryCode.Length);
        builder.Property(x => x.FormatLocale).HasMaxLength(RegionalSettings.LocaleMaxLength).IsUnicode(false).IsRequired();
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
    }

    public void Configure(EntityTypeBuilder<CountrySettingsCurrencyRecord> builder)
    {
        // Sin unicidad por posición: reordenar las monedas intercambia posiciones y el motor las vería repetidas a medio camino.
        builder.ToTable("CountrySettingsCurrencies", MdmDbContext.RegionalSchema);
        builder.HasKey(x => new { x.CountryCode, x.CurrencyCode }).HasName("PK_CountrySettingsCurrencies");
        builder.Property(x => x.CountryCode).IsFixedCode(CountryCode.Length);
        builder.Property(x => x.CurrencyCode).IsFixedCode(3);
        builder.HasIndex(x => x.CurrencyCode).HasDatabaseName("IX_CountrySettingsCurrencies_CurrencyCode");
        builder.HasOne<CountrySettingsRecord>()
            .WithMany(x => x.Currencies)
            .HasForeignKey(x => x.CountryCode)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_CountrySettingsCurrencies_CountryCode");
        builder.HasOne<CurrencyRecord>()
            .WithMany()
            .HasForeignKey(x => x.CurrencyCode)
            .HasPrincipalKey(x => x.Code)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_CountrySettingsCurrencies_CurrencyCode");
    }

    public void Configure(EntityTypeBuilder<CountrySettingsTimeZoneRecord> builder)
    {
        builder.ToTable("CountrySettingsTimeZones", MdmDbContext.RegionalSchema);
        builder.HasKey(x => new { x.CountryCode, x.TimeZone }).HasName("PK_CountrySettingsTimeZones");
        builder.Property(x => x.CountryCode).IsFixedCode(CountryCode.Length);
        builder.Property(x => x.TimeZone).HasMaxLength(RegionalSettings.TimeZoneMaxLength).IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation);
        builder.HasOne<CountrySettingsRecord>()
            .WithMany(x => x.TimeZones)
            .HasForeignKey(x => x.CountryCode)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_CountrySettingsTimeZones_CountryCode");
    }
}

/// <summary>Esquema físico de <c>mdm.UnitsOfMeasure</c> y de su código tributario por país (SC-02 de API-MDM-004, D-068).</summary>
internal sealed class UnitOfMeasureConfiguration : IEntityTypeConfiguration<UnitOfMeasureRecord>, IEntityTypeConfiguration<UnitOfMeasureTaxCodeRecord>
{
    public void Configure(EntityTypeBuilder<UnitOfMeasureRecord> builder)
    {
        builder.ToTable("UnitsOfMeasure", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_UnitsOfMeasure_DimensionId", $"[DimensionId] IS NULL OR [DimensionId] IN ({ReferenceColumns.IdsOf<UnitDimension>()})");
            table.HasCheckConstraint("CK_UnitsOfMeasure_MeasurementSystemId", $"[MeasurementSystemId] IS NULL OR [MeasurementSystemId] IN ({ReferenceColumns.IdsOf<MeasurementSystem>()})");

            // La equivalencia va completa o no va, y solo si se sabe qué magnitud mide.
            table.HasCheckConstraint(
                "CK_UnitsOfMeasure_Conversion",
                "([Factor] IS NULL AND [ReferenceUnEce20Code] IS NULL)"
                + " OR ([Factor] > 0 AND [ReferenceUnEce20Code] IS NOT NULL AND [DimensionId] IS NOT NULL)");
            table.HasCheckConstraint("CK_UnitsOfMeasure_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_UnitsOfMeasure");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(50).UseCollation(MdmDbContext.Collation).IsRequired();
        // La referencian los servicios (D-111).
        builder.HasAlternateKey(x => x.Code).HasName("AK_UnitsOfMeasure_Code");
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.UnEce20Code).HasMaxLength(3).IsUnicode(false);
        builder.Property(x => x.ReferenceUnEce20Code).HasMaxLength(3).IsUnicode(false);
        builder.Property(x => x.Factor).HasPrecision(28, 15);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.Property(x => x.CreatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.CreatedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.UpdatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.UpdatedBy).HasMaxLength(AuditColumns.ActorLength);
    }

    public void Configure(EntityTypeBuilder<UnitOfMeasureTaxCodeRecord> builder)
    {
        // El país es solo su código ISO: el catálogo de unidades no depende de que Geografía lo tenga registrado.
        builder.ToTable("UnitOfMeasureTaxCodes", MdmDbContext.Schema);
        builder.HasKey(x => new { x.UnitId, x.CountryCode }).HasName("PK_UnitOfMeasureTaxCodes");
        builder.Property(x => x.CountryCode).IsFixedCode(CountryCode.Length);
        builder.Property(x => x.Code).HasMaxLength(10).IsUnicode(false).IsRequired();
        builder.HasOne<UnitOfMeasureRecord>()
            .WithMany(x => x.TaxCodes)
            .HasForeignKey(x => x.UnitId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_UnitOfMeasureTaxCodes_UnitId");
    }
}

/// <summary>Esquema físico de <c>mdm.ServiceCategories</c> (SC-01 de API-MDM-004, D-110).</summary>
internal sealed class ServiceCategoryConfiguration : IEntityTypeConfiguration<ServiceCategoryRecord>
{
    public void Configure(EntityTypeBuilder<ServiceCategoryRecord> builder)
    {
        builder.ToTable("ServiceCategories", MdmDbContext.Schema, table => table.HasCheckConstraint("CK_ServiceCategories_Version", "[Version] >= 1"));
        builder.HasKey(x => x.Id).HasName("PK_ServiceCategories");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(50).UseCollation(MdmDbContext.Collation).IsRequired();
        // La referencian los servicios (D-111).
        builder.HasAlternateKey(x => x.Code).HasName("AK_ServiceCategories_Code");
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.Property(x => x.CreatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.CreatedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.UpdatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.UpdatedBy).HasMaxLength(AuditColumns.ActorLength);
    }
}

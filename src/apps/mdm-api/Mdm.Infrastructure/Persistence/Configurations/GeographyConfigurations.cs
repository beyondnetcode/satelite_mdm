using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mdm.Domain.Geography;
using Mdm.Infrastructure.Persistence.Records;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>Lo común de las tablas de lugares (MD-MDM-003 §5).</summary>
internal static class GeographyColumns
{
    internal const int NameLength = 200;
    internal const int VersionLength = 50;

    /// <summary>Código, ruta o nombre ya normalizado: comparación binaria, exacta y con prefijo por índice.</summary>
    internal static PropertyBuilder<string> IsNormalizedCode(this PropertyBuilder<string> property, int length) =>
        property.HasMaxLength(length).IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();

    internal static PropertyBuilder<string> IsNormalizedName(this PropertyBuilder<string> property) =>
        property.HasMaxLength(NameLength).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();

    internal static PropertyBuilder<string> IsDisplayName(this PropertyBuilder<string> property, int length = NameLength) =>
        property.HasMaxLength(length).UseCollation(MdmDbContext.Collation).IsRequired();

    /// <summary>Una fecha desconocida es nula: no se inventa desde cuándo.</summary>
    internal static void HasValidityCheck<T>(this TableBuilder<T> table, string name)
        where T : class =>
        table.HasCheckConstraint($"CK_{name}_Validity", "[ValidTo] IS NULL OR [ValidFrom] IS NULL OR [ValidTo] >= [ValidFrom]");
}

/// <summary>Esquema físico de los lugares, sus nombres y sus códigos (MD-MDM-003 §5.1, §5.3 y §5.4).</summary>
internal sealed class GeoPlaceConfiguration :
    IEntityTypeConfiguration<GeoPlaceRecord>,
    IEntityTypeConfiguration<TradeLocationFunctionRecord>,
    IEntityTypeConfiguration<GeoPlaceNameRecord>,
    IEntityTypeConfiguration<OfficialCodeRecord>
{
    public void Configure(EntityTypeBuilder<GeoPlaceRecord> builder)
    {
        builder.ToTable("GeoPlaces", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_GeoPlaces_TypeId", $"[TypeId] IN ({ReferenceColumns.IdsOf<PlaceType>()})");
            table.HasCheckConstraint("CK_GeoPlaces_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<PlaceStatus>()})");
            table.HasCheckConstraint("CK_GeoPlaces_CountrySelf", "[TypeId] <> 1 OR [CountryPlaceId] = [Id]");
            table.HasCheckConstraint("CK_GeoPlaces_ParentRoot", "([TypeId] = 1 AND [ParentId] IS NULL) OR ([TypeId] <> 1 AND [ParentId] IS NOT NULL)");
            table.HasCheckConstraint(
                "CK_GeoPlaces_LevelOrder",
                "([TypeId] = 1 AND [LevelOrder] = 0) OR ([TypeId] = 2 AND [LevelOrder] BETWEEN 1 AND 6) OR ([TypeId] IN (3, 4) AND [LevelOrder] IS NULL)");
            table.HasCheckConstraint("CK_GeoPlaces_HistoricalValidTo", "[StatusId] <> 3 OR [ValidTo] IS NOT NULL");
            table.HasValidityCheck("GeoPlaces");
            table.HasCheckConstraint("CK_GeoPlaces_Version", "[Version] >= 1");
            table.HasCheckConstraint(
                "CK_GeoPlaces_Trade",
                "([TypeId] = 4 AND [UneceStatusId] IS NOT NULL AND [TradeOriginId] IS NOT NULL) "
                + "OR ([TypeId] <> 4 AND [UneceStatusId] IS NULL AND [UneceStatusDate] IS NULL AND [IataCode] IS NULL AND [TradeOriginId] IS NULL)");
            table.HasCheckConstraint("CK_GeoPlaces_UneceStatusId", $"[UneceStatusId] IN ({ReferenceColumns.IdsOf<UneceStatus>()})");
            table.HasCheckConstraint("CK_GeoPlaces_TradeOriginId", $"[TradeOriginId] IN ({ReferenceColumns.IdsOf<TradeOrigin>()})");
            table.HasCheckConstraint(
                "CK_GeoPlaces_Point",
                "([Latitude] IS NULL AND [Longitude] IS NULL AND [PointPrecisionId] IS NULL AND [PointSourceLicenseId] IS NULL) "
                + "OR ([Latitude] IS NOT NULL AND [Longitude] IS NOT NULL AND [Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180 AND [PointPrecisionId] IS NOT NULL AND [PointSourceLicenseId] IS NOT NULL)");
        });
        builder.HasKey(x => x.Id).HasName("PK_GeoPlaces");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.PathSegment).IsNormalizedCode(40);
        builder.Property(x => x.Path).IsNormalizedCode(400);
        builder.Property(x => x.OfficialName).IsDisplayName();
        builder.Property(x => x.NormalizedName).IsNormalizedName();
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.Property(x => x.Latitude).HasPrecision(9, 6);
        builder.Property(x => x.Longitude).HasPrecision(9, 6);
        builder.Property(x => x.PointSourceVersion).HasMaxLength(GeographyColumns.VersionLength);
        builder.Property(x => x.IataCode).HasMaxLength(3).IsFixedLength().IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation);
        builder.ConfigureAudit();

        builder.HasIndex(x => x.PathSegment).HasFilter("[TypeId] = 4").HasDatabaseName("IX_GeoPlaces_TradeLocations");
        builder.HasOne(x => x.PointSource).WithMany().HasForeignKey(x => x.PointSourceLicenseId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_GeoPlaces_PointSourceLicenseId");
        builder.HasIndex(x => x.Path).IsUnique().HasDatabaseName("UX_GeoPlaces_Path");
        builder.HasIndex(x => new { x.ParentId, x.PathSegment }).IsUnique().HasFilter("[ParentId] IS NOT NULL").HasDatabaseName("UX_GeoPlaces_ParentId_PathSegment");
        builder.HasIndex(x => x.NormalizedName).HasDatabaseName("IX_GeoPlaces_NormalizedName");
        builder.HasIndex(x => new { x.CountryPlaceId, x.TypeId, x.LevelOrder, x.StatusId }).HasDatabaseName("IX_GeoPlaces_Country_Type_Level_Status");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.CountryPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_GeoPlaces_CountryPlaceId");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_GeoPlaces_ParentId");
    }

    public void Configure(EntityTypeBuilder<TradeLocationFunctionRecord> builder)
    {
        var codes = string.Join(", ", DomainEnumeration.GetAll<TradeFunction>().Select(f => $"'{f.Code}'").Order(StringComparer.Ordinal));
        builder.ToTable("TradeLocationFunctions", MdmDbContext.GeographySchema, table =>
            table.HasCheckConstraint("CK_TradeLocationFunctions_FunctionCode", $"[FunctionCode] IN ({codes})"));
        builder.HasKey(x => new { x.GeoPlaceId, x.FunctionCode }).HasName("PK_TradeLocationFunctions");
        builder.Property(x => x.FunctionCode).IsFixedCode(1);
        builder.HasIndex(x => x.FunctionCode).HasDatabaseName("IX_TradeLocationFunctions_FunctionCode");
        builder.HasOne<GeoPlaceRecord>().WithMany(x => x.Functions).HasForeignKey(x => x.GeoPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_TradeLocationFunctions_GeoPlaceId");
    }

    public void Configure(EntityTypeBuilder<GeoPlaceNameRecord> builder)
    {
        builder.ToTable("GeoPlaceNames", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_GeoPlaceNames_KindId", $"[KindId] IN ({ReferenceColumns.IdsOf<PlaceNameKind>()})");
            table.HasValidityCheck("GeoPlaceNames");
        });
        builder.HasKey(x => x.Id).HasName("PK_GeoPlaceNames");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Name).IsDisplayName();
        builder.Property(x => x.NormalizedName).IsNormalizedName();
        builder.Property(x => x.LanguageCode).HasMaxLength(8).IsUnicode(false).IsRequired();
        builder.Property(x => x.SourceVersion).HasMaxLength(GeographyColumns.VersionLength);
        builder.ConfigureAudit();

        builder.HasIndex(x => x.NormalizedName)
            .IncludeProperties(x => new { x.GeoPlaceId, x.ValidFrom, x.ValidTo })
            .HasDatabaseName("IX_GeoPlaceNames_NormalizedName");
        builder.HasIndex(x => x.GeoPlaceId).HasDatabaseName("IX_GeoPlaceNames_GeoPlaceId");
        builder.HasIndex(x => new { x.GeoPlaceId, x.LanguageCode })
            .IsUnique()
            .HasFilter("[KindId] = 1 AND [ValidTo] IS NULL")
            .HasDatabaseName("UX_GeoPlaceNames_GeoPlaceId_Language_Official_Open");
        builder.HasIndex(x => new { x.GeoPlaceId, x.LanguageCode, x.KindId, x.NormalizedName })
            .IsUnique()
            .HasFilter("[ValidTo] IS NULL")
            .HasDatabaseName("UX_GeoPlaceNames_Place_Lang_Kind_Name_Open");
        builder.HasOne<GeoPlaceRecord>().WithMany(x => x.Names).HasForeignKey(x => x.GeoPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_GeoPlaceNames_GeoPlaceId");
        builder.HasOne(x => x.Source).WithMany().HasForeignKey(x => x.SourceLicenseId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_GeoPlaceNames_SourceLicenseId");
    }

    public void Configure(EntityTypeBuilder<OfficialCodeRecord> builder)
    {
        builder.ToTable("OfficialCodes", MdmDbContext.GeographySchema, table => table.HasValidityCheck("OfficialCodes"));
        builder.HasKey(x => x.Id).HasName("PK_OfficialCodes");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Value).IsNormalizedCode(35);
        builder.Property(x => x.SourceVersion).HasMaxLength(GeographyColumns.VersionLength);
        builder.ConfigureAudit();

        // Sin filtro: un código es de un solo lugar para siempre, aunque venza (RN-GEO-01).
        builder.HasIndex(x => new { x.SchemeId, x.Value }).IsUnique().HasDatabaseName("UX_OfficialCodes_SchemeId_Value");
        builder.HasIndex(x => new { x.GeoPlaceId, x.SchemeId }).IsUnique().HasFilter("[ValidTo] IS NULL").HasDatabaseName("UX_OfficialCodes_GeoPlaceId_SchemeId_Open");
        builder.HasIndex(x => x.Value).HasDatabaseName("IX_OfficialCodes_Value");

        // Los únicos por lugar están filtrados: no sirven para leer también lo vencido.
        builder.HasIndex(x => x.GeoPlaceId).HasDatabaseName("IX_OfficialCodes_GeoPlaceId");
        builder.HasOne<GeoPlaceRecord>().WithMany(x => x.Codes).HasForeignKey(x => x.GeoPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_OfficialCodes_GeoPlaceId");
        builder.HasOne(x => x.Scheme).WithMany().HasForeignKey(x => x.SchemeId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_OfficialCodes_SchemeId");
        builder.HasOne(x => x.Source).WithMany().HasForeignKey(x => x.SourceLicenseId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_OfficialCodes_SourceLicenseId");
    }
}

/// <summary>Esquema físico de los esquemas de código y las fuentes (MD-MDM-003 §5.4 y §5.8).</summary>
internal sealed class GeographyCatalogConfiguration : IEntityTypeConfiguration<CodeSchemeRecord>, IEntityTypeConfiguration<SourceLicenseRecord>
{
    public void Configure(EntityTypeBuilder<CodeSchemeRecord> builder)
    {
        builder.ToTable("CodeSchemes", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint(
                "CK_CodeSchemes_AppliesTo",
                "[AppliesToCountry] = 1 OR [AppliesToAdministrativeDivision] = 1 OR [AppliesToLocality] = 1 OR [AppliesToTradeLocation] = 1");
            table.HasCheckConstraint("CK_CodeSchemes_MaxLength", "[MaxLength] BETWEEN 1 AND 35");
            table.HasCheckConstraint("CK_CodeSchemes_PrefixRuleId", $"[PrefixRuleId] IN ({ReferenceColumns.IdsOf<CodePrefixRule>()})");
            table.HasCheckConstraint("CK_CodeSchemes_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_CodeSchemes");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).IsNormalizedCode(30);
        builder.HasIndex(x => x.Code).IsUnique().HasDatabaseName("UX_CodeSchemes_Code");
        builder.Property(x => x.Name).IsDisplayName();
        builder.Property(x => x.Authority).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.ValuePattern).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.CountryPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_CodeSchemes_CountryPlaceId");
        builder.HasOne<SourceLicenseRecord>().WithMany().HasForeignKey(x => x.DefaultSourceLicenseId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_CodeSchemes_DefaultSourceLicenseId");
    }

    public void Configure(EntityTypeBuilder<SourceLicenseRecord> builder)
    {
        builder.ToTable("SourceLicenses", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_SourceLicenses_RedistributionId", $"[RedistributionId] IN ({ReferenceColumns.IdsOf<Redistribution>()})");
            // Sin evidencia, un dato solo se usa dentro (D-048).
            table.HasCheckConstraint("CK_SourceLicenses_Evidence", "[RedistributionId] = 1 OR ([ConfirmedOn] IS NOT NULL AND [EvidenceRef] IS NOT NULL)");
            // Lo mismo para guardar sin plazo lo que responde un servicio (ADR-MDM-004 D4).
            table.HasCheckConstraint("CK_SourceLicenses_Storage", "[PermitsStorage] = 0 OR ([ConfirmedOn] IS NOT NULL AND [EvidenceRef] IS NOT NULL)");
            table.HasCheckConstraint("CK_SourceLicenses_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_SourceLicenses");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).IsNormalizedCode(20);
        // Clave alternativa: el punto de una ubicación la cita por su código.
        builder.HasAlternateKey(x => x.Code).HasName("AK_SourceLicenses_Code");
        builder.Property(x => x.Authority).HasMaxLength(100).IsRequired();
        builder.Property(x => x.LicenseName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.LicenseUrl).HasMaxLength(400);
        builder.Property(x => x.AttributionText).HasMaxLength(500);
        builder.Property(x => x.EvidenceRef).HasMaxLength(400);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
    }
}

/// <summary>Esquema físico de la escalera territorial de cada país (MD-MDM-003 §5.2).</summary>
internal sealed class TerritorialSchemaConfiguration :
    IEntityTypeConfiguration<CountryTerritorialSchemaRecord>,
    IEntityTypeConfiguration<CountryTerritorialLevelRecord>
{
    public void Configure(EntityTypeBuilder<CountryTerritorialSchemaRecord> builder)
    {
        builder.ToTable("CountryTerritorialSchemas", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_CountryTerritorialSchemas_PostalPattern", "[UsesPostalCode] = 0 OR [PostalCodePattern] IS NOT NULL");
            table.HasCheckConstraint("CK_CountryTerritorialSchemas_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.CountryId).HasName("PK_CountryTerritorialSchemas");
        builder.Property(x => x.CountryId).ValueGeneratedNever();
        builder.Property(x => x.PostalCodePattern).HasMaxLength(200);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
        builder.HasOne<CountryRecord>()
            .WithOne()
            .HasForeignKey<CountryTerritorialSchemaRecord>(x => x.CountryId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_CountryTerritorialSchemas_CountryId");
    }

    public void Configure(EntityTypeBuilder<CountryTerritorialLevelRecord> builder)
    {
        builder.ToTable("CountryTerritorialLevels", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_CountryTerritorialLevels_LevelOrder", "[LevelOrder] BETWEEN 1 AND 6");
            table.HasCheckConstraint("CK_CountryTerritorialLevels_CanonicalLabel", "[CanonicalLabel] = CONCAT('ADM', [LevelOrder])");
        });
        builder.HasKey(x => x.Id).HasName("PK_CountryTerritorialLevels");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.CanonicalLabel).IsFixedCode(4);
        builder.Property(x => x.LocalLabel).IsDisplayName(100);
        builder.ConfigureAudit();
        builder.HasIndex(x => new { x.CountryId, x.LevelOrder }).IsUnique().HasDatabaseName("UX_CountryTerritorialLevels_CountryId_LevelOrder");
        builder.HasIndex(x => x.CountryId).IsUnique().HasFilter("[IsAddressLevel] = 1").HasDatabaseName("UX_CountryTerritorialLevels_CountryId_AddressLevel");
        builder.HasOne<CountryTerritorialSchemaRecord>()
            .WithMany(x => x.Levels)
            .HasForeignKey(x => x.CountryId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_CountryTerritorialLevels_CountryId");
        builder.HasOne(x => x.Scheme).WithMany().HasForeignKey(x => x.CanonicalSchemeId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_CountryTerritorialLevels_CanonicalSchemeId");
    }
}

/// <summary>Esquema físico del formato de dirección de cada país (ADR-MDM-002 D14).</summary>
internal sealed class AddressFormatConfiguration :
    IEntityTypeConfiguration<AddressFormatRecord>,
    IEntityTypeConfiguration<AddressFormatFieldRecord>
{
    public void Configure(EntityTypeBuilder<AddressFormatRecord> builder)
    {
        builder.ToTable("AddressFormats", MdmDbContext.GeographySchema, table => table.HasCheckConstraint("CK_AddressFormats_Version", "[Version] >= 1"));
        builder.HasKey(x => x.CountryId).HasName("PK_AddressFormats");
        builder.Property(x => x.CountryId).ValueGeneratedNever();
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
        builder.HasOne<CountryRecord>()
            .WithOne()
            .HasForeignKey<AddressFormatRecord>(x => x.CountryId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_AddressFormats_CountryId");
    }

    public void Configure(EntityTypeBuilder<AddressFormatFieldRecord> builder)
    {
        builder.ToTable("AddressFormatFields", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_AddressFormatFields_FieldId", $"[FieldId] IN ({ReferenceColumns.IdsOf<AddressField>()})");
            table.HasCheckConstraint("CK_AddressFormatFields_LineNumber", "[LineNumber] >= 1 AND [Position] >= 1");
        });
        builder.HasKey(x => new { x.CountryId, x.FieldId }).HasName("PK_AddressFormatFields");
        builder.Property(x => x.Label).IsDisplayName(100);
        builder.HasIndex(x => new { x.CountryId, x.LineNumber, x.Position }).IsUnique().HasDatabaseName("UX_AddressFormatFields_CountryId_Line_Position");
        builder.HasOne<AddressFormatRecord>()
            .WithMany(x => x.Fields)
            .HasForeignKey(x => x.CountryId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_AddressFormatFields_CountryId");
    }
}

using Doukast.Tenancy.Projection;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using DomainCode = Mdm.Domain.Kernel.ValueObjects.Code;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>
/// Esquema físico del agregado Party. Los índices únicos cierran las carreras entre dos Parties; las reglas dentro de una sola las
/// protege su versión, porque toda escritura la sube.
/// </summary>
internal sealed class PartyConfiguration :
    IEntityTypeConfiguration<PartyRecord>,
    IEntityTypeConfiguration<PartyIdentifierRecord>,
    IEntityTypeConfiguration<PartyRoleRecord>,
    IEntityTypeConfiguration<PartyClassificationRecord>,
    IEntityTypeConfiguration<EstablishmentRecord>,
    IEntityTypeConfiguration<EstablishmentPurposeRecord>
{
    public const string UniqueCode = "UX_Parties_TenantId_Code";
    public const string UniqueIdentifier = "UX_PartyIdentifiers_TenantId_Key";
    public const int CatalogCodeLength = 50;

    private const string OrderedValidity = "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]";

    public void Configure(EntityTypeBuilder<PartyRecord> builder)
    {
        builder.ToTable("Parties", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_Parties_TypeId", $"[TypeId] IN ({ReferenceColumns.IdsOf<PartyType>()})");
            table.HasCheckConstraint("CK_Parties_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<PartyStatus>()})");
            table.HasCheckConstraint("CK_Parties_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_Parties");
        builder.Property(x => x.Id).ValueGeneratedNever();
        // Principal de las claves foráneas compuestas: una parte o una empresa solo puede ser del mismo tenant.
        builder.HasAlternateKey(x => new { x.TenantId, x.Id }).HasName("AK_Parties_TenantId_Id");
        builder.Property(x => x.Code).HasMaxLength(DomainCode.MaxLength).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.LegalName).HasMaxLength(PartyNames.MaxLength).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.TradeName).HasMaxLength(PartyNames.MaxLength).UseCollation(MdmDbContext.Collation);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
        // INV-PTY-07: sin filtro por estado, el código de una archivada sigue ocupado.
        builder.HasIndex(x => new { x.TenantId, x.Code }).IsUnique().HasDatabaseName(UniqueCode);
        builder.HasIndex(x => new { x.TenantId, x.LegalName }).HasDatabaseName("IX_Parties_TenantId_LegalName");
        builder.HasOne<TenantProjection>().WithMany()
            .HasForeignKey(x => x.TenantId)
            .HasPrincipalKey(p => p.SsmTenantParentId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_Parties_tenant_TenantId");
        BelongsTo(builder.HasMany(x => x.Identifiers).WithOne(), "FK_PartyIdentifiers_PartyId");
        BelongsTo(builder.HasMany(x => x.Roles).WithOne(), "FK_PartyRoles_PartyId");
        BelongsTo(builder.HasMany(x => x.Classifications).WithOne(), "FK_PartyClassifications_PartyId");
        BelongsTo(builder.HasMany(x => x.Establishments).WithOne(), "FK_Establishments_PartyId");
        BelongsTo(builder.HasMany(x => x.BusinessUnits).WithOne(), "FK_PartyBusinessUnits_PartyId");
        BelongsTo(builder.HasMany(x => x.FillingSites).WithOne(), "FK_FillingSites_PartyId");
    }

    public void Configure(EntityTypeBuilder<PartyIdentifierRecord> builder)
    {
        ConfigurePart(builder, "PartyIdentifiers", OrderedValidity);
        builder.Property(x => x.CountryCode).IsFixedCode(2);
        IsCatalogCode(builder.Property(x => x.SchemeCode));
        builder.Property(x => x.Value).HasMaxLength(CatalogCodeLength).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();
        // INV-PTY-02 (D-074): único dentro del tenant, también vencido o de una Party archivada.
        builder.HasIndex(x => new { x.TenantId, x.CountryCode, x.SchemeCode, x.Value }).IsUnique().HasDatabaseName(UniqueIdentifier);
        builder.HasOne<IdentifierSchemeRecord>().WithMany()
            .HasForeignKey(x => x.SchemeCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PartyIdentifiers_SchemeCode");
        builder.HasIndex(x => x.SchemeCode).HasDatabaseName("IX_PartyIdentifiers_SchemeCode");
    }

    public void Configure(EntityTypeBuilder<PartyRoleRecord> builder)
    {
        ConfigurePart(builder, "PartyRoles", OrderedValidity);
        IsCatalogCode(builder.Property(x => x.RoleTypeCode));
        // Principal de la clave foránea de una referencia externa: su rol es de la misma Party y del mismo tenant.
        builder.HasAlternateKey(x => new { x.TenantId, x.PartyId, x.Id }).HasName("AK_PartyRoles_TenantId_PartyId_Id");
        builder.ToTable(table =>
        {
            table.HasCheckConstraint("CK_PartyRoles_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<PartyRoleStatus>()})");
            table.HasCheckConstraint(
                "CK_PartyRoles_Company",
                $"[CompanyPartyId] IS NULL OR ([CompanyPartyId] <> [PartyId] AND [RoleTypeCode] <> '{RoleType.InternalCompany}')");
        });
        builder.HasOne<PartyRoleTypeRecord>().WithMany()
            .HasForeignKey(x => x.RoleTypeCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PartyRoles_RoleTypeCode");
        builder.HasOne<PartyRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.CompanyPartyId })
            .HasPrincipalKey(p => new { p.TenantId, p.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_PartyRoles_CompanyPartyId");
        builder.HasIndex(x => new { x.TenantId, x.CompanyPartyId }).HasDatabaseName("IX_PartyRoles_TenantId_CompanyPartyId");
        builder.HasIndex(x => x.RoleTypeCode).HasDatabaseName("IX_PartyRoles_RoleTypeCode");
        // «Los clientes vigentes»: el filtro por rol del listado.
        builder.HasIndex(x => new { x.TenantId, x.RoleTypeCode, x.StatusId }).HasDatabaseName("IX_PartyRoles_TenantId_RoleTypeCode_StatusId");
    }

    public void Configure(EntityTypeBuilder<PartyClassificationRecord> builder)
    {
        ConfigurePart(builder, "PartyClassifications", OrderedValidity);
        IsCatalogCode(builder.Property(x => x.SchemeCode));
        IsCatalogCode(builder.Property(x => x.ValueCode));
        builder.HasOne<PartyClassificationValueRecord>().WithMany()
            .HasForeignKey(x => new { x.SchemeCode, x.ValueCode })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_PartyClassifications_Value");
        builder.HasIndex(x => new { x.SchemeCode, x.ValueCode }).HasDatabaseName("IX_PartyClassifications_SchemeCode_ValueCode");
    }

    public void Configure(EntityTypeBuilder<EstablishmentRecord> builder)
    {
        ConfigurePart(builder, "Establishments", null);
        // Principal de la clave foránea de sus lugares de llenado: la sede es de la misma Party y del mismo tenant.
        builder.HasAlternateKey(x => new { x.TenantId, x.PartyId, x.Id }).HasName("AK_Establishments_TenantId_PartyId_Id");
        builder.ToTable(table =>
        {
            table.HasCheckConstraint(
                "CK_Establishments_Closure",
                "([IsClosed] = 0 AND [ClosedAt] IS NULL AND [ClosedBy] IS NULL) OR ([IsClosed] = 1 AND [ClosedAt] IS NOT NULL AND [IsActive] = 0)");
            // ADR-MDM-002 D12: con lugar, sus nombres se leen de Geografía y no se copian.
            table.HasCheckConstraint("CK_Establishments_AddressText", "[GeoPlaceId] IS NULL OR ([LocalityText] IS NULL AND [AdministrativeAreaText] IS NULL)");
            // ADR-MDM-003 D4: su ubicación o su dirección propia, una de las dos.
            table.HasCheckConstraint(
                "CK_Establishments_Location",
                "([LocationId] IS NULL AND [AddressLine1] IS NOT NULL AND [AddressCountryCode] IS NOT NULL)"
                + " OR ([LocationId] IS NOT NULL AND [AddressLine1] IS NULL AND [AddressLine2] IS NULL AND [AddressCountryCode] IS NULL AND [GeoPlaceId] IS NULL"
                + " AND [LocalityText] IS NULL AND [AdministrativeAreaText] IS NULL AND [PostalCode] IS NULL AND [AddressReference] IS NULL)");
        });
        builder.HasOne<LocationRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.LocationId })
            .HasPrincipalKey(l => new { l.TenantId, l.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_Establishments_LocationId");
        builder.HasIndex(x => new { x.TenantId, x.LocationId }).HasDatabaseName("IX_Establishments_TenantId_LocationId");
        builder.Property(x => x.Code).HasMaxLength(DomainCode.MaxLength).UseCollation(MdmDbContext.Collation).IsRequired();
        IsCatalogCode(builder.Property(x => x.KindCode));
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.TaxEstablishmentCode).HasMaxLength(4).IsFixedLength().IsUnicode(false);
        builder.Property(x => x.ClosedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.PlacedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.ClosedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.AddressLine1).HasMaxLength(200);
        builder.Property(x => x.AddressLine2).HasMaxLength(200);
        builder.Property(x => x.AddressCountryCode).HasMaxLength(2).IsFixedLength().IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation);
        builder.Property(x => x.LocalityText).HasMaxLength(100);
        builder.Property(x => x.AdministrativeAreaText).HasMaxLength(100);
        builder.Property(x => x.PostalCode).HasMaxLength(20);
        builder.Property(x => x.AddressReference).HasMaxLength(200);
        // INV-PTY-08 e INV-PTY-09.
        builder.HasIndex(x => new { x.PartyId, x.Code }).IsUnique().HasDatabaseName("UX_Establishments_PartyId_Code");
        builder.HasIndex(x => x.PartyId)
            .IsUnique()
            .HasFilter("[IsPrincipal] = 1 AND [IsActive] = 1 AND [IsClosed] = 0")
            .HasDatabaseName("UX_Establishments_PartyId_Principal");
        builder.HasOne<EstablishmentKindRecord>().WithMany()
            .HasForeignKey(x => x.KindCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Establishments_KindCode");
        builder.HasIndex(x => x.KindCode).HasDatabaseName("IX_Establishments_KindCode");
        builder.HasOne<GeoPlaceRecord>().WithMany()
            .HasForeignKey(x => x.GeoPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Establishments_GeoPlaceId");
        builder.HasIndex(x => x.GeoPlaceId).HasDatabaseName("IX_Establishments_GeoPlaceId");
        builder.HasMany(x => x.Purposes).WithOne()
            .HasForeignKey(x => x.EstablishmentId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_EstablishmentPurposes_EstablishmentId");
    }

    public void Configure(EntityTypeBuilder<EstablishmentPurposeRecord> builder)
    {
        builder.ToTable("EstablishmentPurposes", MdmDbContext.Schema, table =>
            table.HasCheckConstraint("CK_EstablishmentPurposes_PurposeId", $"[PurposeId] IN ({ReferenceColumns.IdsOf<AddressPurpose>()})"));
        builder.HasKey(x => new { x.EstablishmentId, x.PurposeId }).HasName("PK_EstablishmentPurposes");
    }

    private static void BelongsTo<TPart>(ReferenceCollectionBuilder<PartyRecord, TPart> relation, string name)
        where TPart : PartyPartRecord =>
        relation.HasForeignKey(x => new { x.TenantId, x.PartyId })
            .HasPrincipalKey(p => new { p.TenantId, p.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName(name);

    internal static void ConfigurePart<TPart>(EntityTypeBuilder<TPart> builder, string table, string? validity)
        where TPart : PartyPartRecord
    {
        builder.ToTable(table, MdmDbContext.Schema, t =>
        {
            if (validity is not null)
            {
                t.HasCheckConstraint($"CK_{table}_Validity", validity);
            }
        });
        builder.HasKey(x => x.Id).HasName("PK_" + table);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.HasIndex(x => new { x.TenantId, x.PartyId }).HasDatabaseName($"IX_{table}_TenantId_PartyId");
    }

    internal static void IsCatalogCode(PropertyBuilder<string> property) =>
        property.HasMaxLength(CatalogCodeLength).IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();
}

/// <summary>Catálogos de Party. Son de la plataforma: los mismos para todos los tenants.</summary>
internal sealed class PartyCatalogConfiguration :
    IEntityTypeConfiguration<IdentifierSchemeRecord>,
    IEntityTypeConfiguration<PartyRoleTypeRecord>,
    IEntityTypeConfiguration<PartyClassificationSchemeRecord>,
    IEntityTypeConfiguration<PartyClassificationValueRecord>,
    IEntityTypeConfiguration<EstablishmentKindRecord>
{
    public void Configure(EntityTypeBuilder<IdentifierSchemeRecord> builder)
    {
        ConfigureCatalog(builder, "IdentifierSchemes");
        builder.ToTable(t => t.HasCheckConstraint("CK_IdentifierSchemes_Length", "[MinLength] >= 1 AND [MaxLength] >= [MinLength] AND [MaxLength] <= 50"));
        builder.Property(x => x.CountryCode).IsFixedCode(2);
        builder.Property(x => x.IssuingAuthority).HasMaxLength(200);
        builder.Property(x => x.Pattern).HasMaxLength(200);
        builder.Property(x => x.FormatHint).HasMaxLength(200);
        builder.Property(x => x.Example).HasMaxLength(50);
        builder.Property(x => x.Iso6523Icd).HasMaxLength(4).IsFixedLength().IsUnicode(false);
    }

    public void Configure(EntityTypeBuilder<PartyRoleTypeRecord> builder)
    {
        ConfigureCatalog(builder, "PartyRoleTypes");
        builder.ToTable(t => t.HasCheckConstraint("CK_PartyRoleTypes_NatureId", $"[NatureId] IN ({ReferenceColumns.IdsOf<RoleNature>()})"));
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.UnEdifact3035Code).HasMaxLength(2).IsFixedLength().IsUnicode(false);
    }

    public void Configure(EntityTypeBuilder<PartyClassificationSchemeRecord> builder)
    {
        ConfigureCatalog(builder, "PartyClassificationSchemes");
        builder.HasMany(x => x.Values).WithOne()
            .HasForeignKey(x => x.SchemeCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PartyClassificationValues_SchemeCode");
    }

    public void Configure(EntityTypeBuilder<PartyClassificationValueRecord> builder)
    {
        builder.ToTable("PartyClassificationValues", MdmDbContext.Schema);
        builder.HasKey(x => new { x.SchemeCode, x.Code }).HasName("PK_PartyClassificationValues");
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.SchemeCode));
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.Code));
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
    }

    public void Configure(EntityTypeBuilder<EstablishmentKindRecord> builder) => ConfigureCatalog(builder, "EstablishmentKinds");

    internal static void ConfigureCatalog<T>(EntityTypeBuilder<T> builder, string table)
        where T : PartyCatalogRecord
    {
        builder.ToTable(table, MdmDbContext.Schema, t => t.HasCheckConstraint($"CK_{table}_Version", "[Version] >= 1"));
        builder.HasKey(x => x.Code).HasName("PK_" + table);
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.Code));
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
    }
}

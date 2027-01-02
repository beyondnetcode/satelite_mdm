using Doukast.Tenancy.Projection;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using Mdm.Domain.Regional;
using Mdm.Domain.Services;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>
/// Esquema físico del agregado Service (D-111). El índice único del código cierra la carrera entre dos altas; las reglas dentro de un servicio las
/// protege su versión, porque toda escritura la sube.
/// </summary>
internal sealed class ServiceConfiguration :
    IEntityTypeConfiguration<ServiceRecord>,
    IEntityTypeConfiguration<ServiceUsageRecord>,
    IEntityTypeConfiguration<ServiceTaxTreatmentRecord>,
    IEntityTypeConfiguration<ServiceUsageAssignmentRecord>,
    IEntityTypeConfiguration<ServiceHistoryRecord>
{
    private const int TextLength = 500;

    public void Configure(EntityTypeBuilder<ServiceRecord> builder)
    {
        builder.ToTable("Services", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_Services_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<ServiceStatus>()})");
            table.HasCheckConstraint("CK_Services_Version", "[Version] >= 1");
            table.HasCheckConstraint("CK_Services_Validity", "[ValidTo] IS NULL OR [ValidFrom] IS NULL OR [ValidTo] >= [ValidFrom]");

            // Solo un borrador espera su activación.
            table.HasCheckConstraint(
                "CK_Services_ActivationPending",
                $"([ActivationPendingBy] IS NULL AND [ActivationPendingAt] IS NULL AND [ActivationPendingComment] IS NULL)"
                + $" OR ([ActivationPendingBy] IS NOT NULL AND [ActivationPendingAt] IS NOT NULL AND [StatusId] = {ServiceStatus.Draft.Id})");

            // Lo publicado tuvo una primera activación, con inicio y con dos personas distintas; un borrador o un descartado, ninguna.
            table.HasCheckConstraint(
                "CK_Services_FirstActivation",
                $"([FirstActivatedAt] IS NULL AND [ActivatedBy] IS NULL AND [ActivationRequestedBy] IS NULL AND [StatusId] IN ({ServiceStatus.Draft.Id}, {ServiceStatus.Discarded.Id}))"
                + " OR ([FirstActivatedAt] IS NOT NULL AND [ActivatedBy] IS NOT NULL AND [ActivationRequestedBy] IS NOT NULL AND [ValidFrom] IS NOT NULL"
                + $" AND [ActivatedBy] <> [ActivationRequestedBy] AND [StatusId] NOT IN ({ServiceStatus.Draft.Id}, {ServiceStatus.Discarded.Id}))");
        });
        builder.HasKey(x => x.Id).HasName("PK_Services");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.HasAlternateKey(x => new { x.TenantId, x.Id }).HasName("AK_Services_TenantId_Id");
        builder.Property(x => x.Code).HasMaxLength(ServiceCode.MaxLength).IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(Name.MaxLength).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.InvoiceDescription).HasMaxLength(ServiceData.MaxInvoiceDescription);
        // Con la misma forma que la columna a la que apuntan.
        builder.Property(x => x.CategoryCode).HasMaxLength(PartyConfiguration.CatalogCodeLength).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.UnitOfMeasureCode).HasMaxLength(PartyConfiguration.CatalogCodeLength).UseCollation(MdmDbContext.Collation).IsRequired();
        IsOptionalCode(builder.Property(x => x.AdditionalDataProfileCode));
        builder.Property(x => x.ActivationPendingBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.ActivationPendingAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.ActivationPendingComment).HasMaxLength(TextLength);
        builder.Property(x => x.FirstActivatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.ActivatedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.ActivationRequestedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();

        ConfigureLinks(builder);
    }

    public void Configure(EntityTypeBuilder<ServiceUsageRecord> builder)
    {
        builder.ToTable("ServiceUsages", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_ServiceUsages_KindId", $"[KindId] IN ({ReferenceColumns.IdsOf<UsageKind>()})");
            table.HasCheckConstraint("CK_ServiceUsages_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<UsageStatus>()})");
            table.HasCheckConstraint("CK_ServiceUsages_SupplierRole", $"[RequiredSupplierRoleTypeCode] IS NULL OR [KindId] = {UsageKind.PURCHASE.Id}");
        });
        // INV-SRV-02: uno por clase.
        builder.HasKey(x => new { x.ServiceId, x.KindId }).HasName("PK_ServiceUsages");
        builder.HasAlternateKey(x => new { x.TenantId, x.ServiceId, x.KindId }).HasName("AK_ServiceUsages_TenantId_ServiceId_KindId");
        // Lo asigna la aplicación; el de la base es para los usos anteriores a la columna y para una réplica que aún no la conoce.
        builder.Property(x => x.Id).HasDefaultValueSql("NEWID()").ValueGeneratedNever();
        builder.HasIndex(x => x.Id).IsUnique().HasDatabaseName("UX_ServiceUsages_Id");
        IsOptionalCode(builder.Property(x => x.RequiredSupplierRoleTypeCode));
        builder.HasOne<PartyRoleTypeRecord>().WithMany()
            .HasForeignKey(x => x.RequiredSupplierRoleTypeCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ServiceUsages_RequiredSupplierRoleTypeCode");
        builder.HasIndex(x => x.RequiredSupplierRoleTypeCode).HasDatabaseName("IX_ServiceUsages_RequiredSupplierRoleTypeCode");
        builder.HasMany(x => x.TaxTreatments).WithOne()
            .HasForeignKey(x => new { x.TenantId, x.ServiceId, x.KindId })
            .HasPrincipalKey(u => new { u.TenantId, u.ServiceId, u.KindId })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_ServiceTaxTreatments_Usage");
        builder.HasMany(x => x.Assignments).WithOne()
            .HasForeignKey(x => new { x.TenantId, x.ServiceId, x.KindId })
            .HasPrincipalKey(u => new { u.TenantId, u.ServiceId, u.KindId })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_ServiceUsageAssignments_Usage");
    }

    public void Configure(EntityTypeBuilder<ServiceTaxTreatmentRecord> builder)
    {
        builder.ToTable("ServiceTaxTreatments", MdmDbContext.Schema, table =>
            table.HasCheckConstraint("CK_ServiceTaxTreatments_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]"));
        builder.HasKey(x => x.Id).HasName("PK_ServiceTaxTreatments");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.CountryCode).IsFixedCode(CountryCode.Length);
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.TaxAffectationTypeCode));
        IsOptionalCode(builder.Property(x => x.DetractionCode));
        builder.HasIndex(x => new { x.TenantId, x.ServiceId, x.KindId }).HasDatabaseName("IX_ServiceTaxTreatments_TenantId_ServiceId_KindId");
        // INV-SRV-05: el código es de ese país.
        builder.HasOne<TaxAffectationTypeRecord>().WithMany()
            .HasForeignKey(x => new { x.CountryCode, x.TaxAffectationTypeCode })
            .HasPrincipalKey(a => new { a.CountryCode, a.Code })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_ServiceTaxTreatments_TaxAffectationTypeCode");
        builder.HasOne<DetractionCodeRecord>().WithMany()
            .HasForeignKey(x => new { x.CountryCode, x.DetractionCode })
            .HasPrincipalKey(d => new { d.CountryCode, d.Code })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_ServiceTaxTreatments_DetractionCode");
        builder.HasIndex(x => new { x.CountryCode, x.TaxAffectationTypeCode }).HasDatabaseName("IX_ServiceTaxTreatments_TaxAffectationTypeCode");
        builder.HasIndex(x => new { x.CountryCode, x.DetractionCode }).HasDatabaseName("IX_ServiceTaxTreatments_DetractionCode");
    }

    public void Configure(EntityTypeBuilder<ServiceUsageAssignmentRecord> builder)
    {
        builder.ToTable("ServiceUsageAssignments", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_ServiceUsageAssignments_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<AssignmentStatus>()})");

            // Solo una terminada puede estar anulada: su «hasta», el día anterior a su «desde».
            table.HasCheckConstraint(
                "CK_ServiceUsageAssignments_Validity",
                $"[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom] OR ([StatusId] = {AssignmentStatus.Ended.Id} AND [ValidTo] = DATEADD(day, -1, [ValidFrom]))");
            table.HasCheckConstraint(
                "CK_ServiceUsageAssignments_Closure",
                $"([StatusId] = {AssignmentStatus.Active.Id} AND [EndedAt] IS NULL AND [EndedBy] IS NULL AND [EndReason] IS NULL)"
                + $" OR ([StatusId] = {AssignmentStatus.Ended.Id} AND [EndedAt] IS NOT NULL AND [EndedBy] IS NOT NULL AND [ValidTo] IS NOT NULL)");
        });
        builder.HasKey(x => x.Id).HasName("PK_ServiceUsageAssignments");
        builder.Property(x => x.Id).ValueGeneratedNever();
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.BusinessUnitCode));
        builder.Property(x => x.EndedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.EndedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.EndReason).HasMaxLength(LifecycleReason.MaxLength);
        builder.Property(x => x.CreatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.CreatedBy).HasMaxLength(AuditColumns.ActorLength).IsRequired();
        builder.HasOne(x => x.Party).WithMany()
            .HasForeignKey(x => new { x.TenantId, x.PartyId })
            .HasPrincipalKey(p => new { p.TenantId, p.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_ServiceUsageAssignments_PartyId");
        builder.HasOne<BusinessUnitRecord>().WithMany()
            .HasForeignKey(x => x.BusinessUnitCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ServiceUsageAssignments_BusinessUnitCode");
        builder.HasIndex(x => x.BusinessUnitCode).HasDatabaseName("IX_ServiceUsageAssignments_BusinessUnitCode");
        builder.HasIndex(x => new { x.TenantId, x.ServiceId, x.KindId }).HasDatabaseName("IX_ServiceUsageAssignments_TenantId_ServiceId_KindId");
        builder.HasIndex(x => new { x.TenantId, x.PartyId }).HasDatabaseName("IX_ServiceUsageAssignments_TenantId_PartyId");
        builder.HasIndex(x => new { x.TenantId, x.BusinessUnitCode }).HasDatabaseName("IX_ServiceUsageAssignments_TenantId_BusinessUnitCode");
    }

    public void Configure(EntityTypeBuilder<ServiceHistoryRecord> builder)
    {
        builder.ToTable("ServiceHistory", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_ServiceHistory_Version", "[Version] >= 1");
            table.HasCheckConstraint("CK_ServiceHistory_UsageKindId", $"[UsageKindId] IS NULL OR [UsageKindId] IN ({ReferenceColumns.IdsOf<UsageKind>()})");
        });
        builder.HasKey(x => new { x.ServiceId, x.Version }).HasName("PK_ServiceHistory");
        builder.Property(x => x.EventType).HasMaxLength(100).IsUnicode(false).IsRequired();
        builder.Property(x => x.OccurredAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.Actor).HasMaxLength(AuditColumns.ActorLength).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(LifecycleReason.MaxLength);
        builder.Property(x => x.Comment).HasMaxLength(TextLength);
        builder.HasOne<ServiceRecord>().WithMany()
            .HasForeignKey(x => new { x.TenantId, x.ServiceId })
            .HasPrincipalKey(s => new { s.TenantId, s.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_ServiceHistory_ServiceId");
        builder.HasIndex(x => new { x.TenantId, x.ServiceId }).HasDatabaseName("IX_ServiceHistory_TenantId_ServiceId");
    }

    /// <summary>Índices y claves foráneas del servicio.</summary>
    private static void ConfigureLinks(EntityTypeBuilder<ServiceRecord> builder)
    {
        // INV-SRV-01: sin filtro por estado, el código de uno descartado sigue ocupado.
        builder.HasIndex(x => new { x.TenantId, x.Code }).IsUnique().HasDatabaseName("UX_Services_TenantId_Code");
        builder.HasIndex(x => new { x.TenantId, x.Name }).HasDatabaseName("IX_Services_TenantId_Name");
        builder.HasIndex(x => x.CategoryCode).HasDatabaseName("IX_Services_CategoryCode");
        builder.HasIndex(x => x.UnitOfMeasureCode).HasDatabaseName("IX_Services_UnitOfMeasureCode");
        builder.HasIndex(x => x.AdditionalDataProfileCode).HasDatabaseName("IX_Services_AdditionalDataProfileCode");
        builder.HasOne<TenantProjection>().WithMany()
            .HasForeignKey(x => x.TenantId)
            .HasPrincipalKey(p => p.SsmTenantParentId)
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_Services_tenant_TenantId");
        builder.HasOne<ServiceCategoryRecord>().WithMany()
            .HasForeignKey(x => x.CategoryCode).HasPrincipalKey(c => c.Code).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Services_CategoryCode");
        builder.HasOne<UnitOfMeasureRecord>().WithMany()
            .HasForeignKey(x => x.UnitOfMeasureCode).HasPrincipalKey(u => u.Code).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Services_UnitOfMeasureCode");
        builder.HasOne<AdditionalDataProfileRecord>().WithMany()
            .HasForeignKey(x => x.AdditionalDataProfileCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Services_AdditionalDataProfileCode");
        builder.HasMany(x => x.Usages).WithOne()
            .HasForeignKey(x => new { x.TenantId, x.ServiceId })
            .HasPrincipalKey(s => new { s.TenantId, s.Id })
            .OnDelete(DeleteBehavior.NoAction)
            .HasConstraintName("FK_ServiceUsages_ServiceId");
    }

    private static void IsOptionalCode(PropertyBuilder<string?> property) =>
        property.HasMaxLength(PartyConfiguration.CatalogCodeLength).IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation);
}

/// <summary>Los catálogos del servicio que son de la plataforma: códigos tributarios por país y perfiles de datos adicionales (D-111).</summary>
internal sealed class ServiceTaxCatalogConfiguration :
    IEntityTypeConfiguration<TaxAffectationTypeRecord>,
    IEntityTypeConfiguration<DetractionCodeRecord>,
    IEntityTypeConfiguration<DetractionRateRecord>,
    IEntityTypeConfiguration<AdditionalDataProfileRecord>
{
    public void Configure(EntityTypeBuilder<TaxAffectationTypeRecord> builder)
    {
        ConfigureTax(builder, "TaxAffectationTypes");
        builder.HasAlternateKey(x => new { x.CountryCode, x.Code }).HasName("AK_TaxAffectationTypes_CountryCode_Code");
    }

    public void Configure(EntityTypeBuilder<DetractionCodeRecord> builder)
    {
        ConfigureTax(builder, "DetractionCodes");
        builder.HasAlternateKey(x => new { x.CountryCode, x.Code }).HasName("AK_DetractionCodes_CountryCode_Code");
        builder.HasMany(x => x.Rates).WithOne()
            .HasForeignKey(x => x.DetractionCode).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_DetractionRates_DetractionCode");
    }

    public void Configure(EntityTypeBuilder<DetractionRateRecord> builder)
    {
        builder.ToTable("DetractionRates", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_DetractionRates_RatePercent", "[RatePercent] >= 0 AND [RatePercent] <= 100");
            table.HasCheckConstraint("CK_DetractionRates_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
        });
        builder.HasKey(x => new { x.DetractionCode, x.ValidFrom }).HasName("PK_DetractionRates");
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.DetractionCode));
        builder.Property(x => x.RatePercent).HasPrecision(5, 2);
    }

    public void Configure(EntityTypeBuilder<AdditionalDataProfileRecord> builder) => ConfigureCatalog(builder, "AdditionalDataProfiles");

    private static void ConfigureTax<T>(EntityTypeBuilder<T> builder, string table)
        where T : TaxCatalogRecord
    {
        ConfigureCatalog(builder, table);
        builder.Property(x => x.CountryCode).IsFixedCode(CountryCode.Length);
        builder.Property(x => x.OfficialCode).HasMaxLength(10).IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();
        builder.Property(x => x.FirstActivatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.FirstActivatedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.VerifiedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.VerifiedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.ToTable(t => t.HasCheckConstraint(
            $"CK_{table}_Verification",
            "([VerifiedAt] IS NULL AND [VerifiedBy] IS NULL AND [VerifiedVersion] IS NULL) OR ([VerifiedAt] IS NOT NULL AND [VerifiedBy] IS NOT NULL AND [VerifiedVersion] IS NOT NULL)"));
        builder.HasIndex(x => new { x.CountryCode, x.OfficialCode }).IsUnique().HasDatabaseName($"UX_{table}_CountryCode_OfficialCode");
    }

    private static void ConfigureCatalog<T>(EntityTypeBuilder<T> builder, string table)
        where T : ServiceCatalogRecord
    {
        builder.ToTable(table, MdmDbContext.Schema, t => t.HasCheckConstraint($"CK_{table}_Version", "[Version] >= 1"));
        builder.HasKey(x => x.Code).HasName("PK_" + table);
        PartyConfiguration.IsCatalogCode(builder.Property(x => x.Code));
        builder.Property(x => x.Name).HasMaxLength(200).UseCollation(MdmDbContext.Collation).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.Property(x => x.CreatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.CreatedBy).HasMaxLength(AuditColumns.ActorLength);
        builder.Property(x => x.UpdatedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.UpdatedBy).HasMaxLength(AuditColumns.ActorLength);
    }
}

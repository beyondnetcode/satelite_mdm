using Doukast.Tenancy.Projection;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Geography.Successions;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>Esquema físico de las sucesiones (MD-MDM-003 §5.6). Las decisiones sobre direcciones son del tenant: viven en <c>mdm</c>.</summary>
internal sealed class SuccessionConfiguration :
    IEntityTypeConfiguration<SuccessionRecord>,
    IEntityTypeConfiguration<SuccessionParticipantRecord>,
    IEntityTypeConfiguration<GeoPlaceSuccessorRecord>,
    IEntityTypeConfiguration<SuccessionAddressReviewRecord>
{
    private const int ActorLength = 100;
    private const int ReasonLength = 500;

    public void Configure(EntityTypeBuilder<SuccessionRecord> builder)
    {
        builder.ToTable("Successions", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_Successions_TypeId", $"[TypeId] IN ({ReferenceColumns.IdsOf<SuccessionType>()})");
            table.HasCheckConstraint("CK_Successions_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<SuccessionStatus>()})");
            table.HasCheckConstraint(
                "CK_Successions_Decision",
                "([StatusId] = 1 AND [DecidedAt] IS NULL AND [DecidedBy] IS NULL) OR ([StatusId] <> 1 AND [DecidedAt] IS NOT NULL AND [DecidedBy] IS NOT NULL)");
            // La regla de las dos personas, también en la base.
            table.HasCheckConstraint("CK_Successions_DecidedBy", "[DecidedBy] IS NULL OR [DecidedBy] <> [ProposedBy]");
            table.HasCheckConstraint("CK_Successions_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_Successions");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.LegalAct).HasMaxLength(300).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(ReasonLength);
        builder.Property(x => x.ProposedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.ProposedBy).HasMaxLength(ActorLength).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();
        builder.Property(x => x.DecidedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.DecidedBy).HasMaxLength(ActorLength).UseCollation(ReferenceColumns.BinaryCollation);
        builder.Property(x => x.DecisionReason).HasMaxLength(ReasonLength);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.HasIndex(x => new { x.StatusId, x.EffectiveOn, x.Id }).HasDatabaseName("IX_Successions_StatusId_EffectiveOn");
        builder.HasIndex(x => new { x.EffectiveOn, x.Id }).HasDatabaseName("IX_Successions_EffectiveOn");
    }

    public void Configure(EntityTypeBuilder<SuccessionParticipantRecord> builder)
    {
        builder.ToTable("SuccessionParticipants", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_SuccessionParticipants_RoleId", $"[RoleId] IN ({ReferenceColumns.IdsOf<ParticipantRole>()})");
            table.HasCheckConstraint(
                "CK_SuccessionParticipants_Continues", "([RoleId] = 1 AND [ContinuesAfter] IS NOT NULL) OR ([RoleId] <> 1 AND [ContinuesAfter] IS NULL)");
            table.HasCheckConstraint(
                "CK_SuccessionParticipants_NewCode", "([NewSchemeCode] IS NULL AND [NewCodeValue] IS NULL) OR ([NewSchemeCode] IS NOT NULL AND [NewCodeValue] IS NOT NULL)");
            table.HasCheckConstraint("CK_SuccessionParticipants_Applied", "[AppliedAt] IS NULL OR [FailedAt] IS NULL");
            table.HasCheckConstraint(
                "CK_SuccessionParticipants_PreviousParent", "[PreviousParentId] IS NULL OR ([NewParentId] IS NOT NULL AND [AppliedAt] IS NOT NULL)");
        });
        builder.HasKey(x => x.Id).HasName("PK_SuccessionParticipants");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.NewSchemeCode!).IsNormalizedCode(30).IsRequired(false);
        builder.Property(x => x.NewCodeValue!).IsNormalizedCode(35).IsRequired(false);
        builder.Property(x => x.NewOfficialName!).IsDisplayName().IsRequired(false);
        builder.Property(x => x.AppliedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.FailedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.FailureReason).HasMaxLength(100).IsUnicode(false);
        builder.HasIndex(x => new { x.SuccessionId, x.GeoPlaceId }).IsUnique().HasDatabaseName("UX_SuccessionParticipants_SuccessionId_GeoPlaceId");
        builder.HasIndex(x => x.GeoPlaceId).HasDatabaseName("IX_SuccessionParticipants_GeoPlaceId");
        builder.HasOne(x => x.Succession).WithMany(x => x.Participants).HasForeignKey(x => x.SuccessionId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_SuccessionParticipants_SuccessionId");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.GeoPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_SuccessionParticipants_GeoPlaceId");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.NewParentId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_SuccessionParticipants_NewParentId");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.PreviousParentId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_SuccessionParticipants_PreviousParentId");
    }

    public void Configure(EntityTypeBuilder<GeoPlaceSuccessorRecord> builder)
    {
        builder.ToTable("GeoPlaceSuccessors", MdmDbContext.GeographySchema, table =>
            table.HasCheckConstraint("CK_GeoPlaceSuccessors_Other", "[SuccessorId] <> [GeoPlaceId]"));
        builder.HasKey(x => new { x.GeoPlaceId, x.SuccessorId }).HasName("PK_GeoPlaceSuccessors");
        builder.HasOne<GeoPlaceRecord>().WithMany(x => x.Successors).HasForeignKey(x => x.GeoPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_GeoPlaceSuccessors_GeoPlaceId");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.SuccessorId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_GeoPlaceSuccessors_SuccessorId");
    }

    public void Configure(EntityTypeBuilder<SuccessionAddressReviewRecord> builder)
    {
        builder.ToTable("SuccessionAddressReviews", MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint("CK_SuccessionAddressReviews_OwnerTypeId", $"[OwnerTypeId] IN ({ReferenceColumns.IdsOf<AddressOwnerType>()})");
            table.HasCheckConstraint(
                "CK_SuccessionAddressReviews_Decision",
                $"([DecisionId] = {AddressReviewDecision.Reassign.Id} AND [TargetPlaceId] IS NOT NULL) OR ([DecisionId] = {AddressReviewDecision.Keep.Id} AND [TargetPlaceId] IS NULL)");
        });
        builder.HasKey(x => new { x.SuccessionId, x.OwnerId }).HasName(DuplicateKeyConflictException.AddressReview);
        builder.Property(x => x.ResolvedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.ResolvedBy).HasMaxLength(ActorLength).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(ReasonLength);
        builder.HasIndex(x => x.TenantId).HasDatabaseName("IX_SuccessionAddressReviews_TenantId");
        builder.HasOne<SuccessionRecord>().WithMany().HasForeignKey(x => x.SuccessionId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_SuccessionAddressReviews_SuccessionId");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.TargetPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_SuccessionAddressReviews_TargetPlaceId");
        builder.HasOne<TenantProjection>().WithMany().HasForeignKey(x => x.TenantId).HasPrincipalKey(p => p.SsmTenantParentId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_SuccessionAddressReviews_tenant_TenantId");
    }
}

/// <summary>Esquema físico de las zonas postales (MD-MDM-003 §5.5).</summary>
internal sealed class PostalZoneConfiguration : IEntityTypeConfiguration<PostalZoneRecord>, IEntityTypeConfiguration<PostalZonePlaceRecord>
{
    public void Configure(EntityTypeBuilder<PostalZoneRecord> builder)
    {
        builder.ToTable("PostalZones", MdmDbContext.GeographySchema, table =>
        {
            table.HasValidityCheck("PostalZones");
            table.HasCheckConstraint("CK_PostalZones_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_PostalZones");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).IsNormalizedCode(20);
        builder.Property(x => x.SourceVersion).HasMaxLength(GeographyColumns.VersionLength);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();
        builder.ConfigureAudit();
        builder.HasIndex(x => new { x.CountryPlaceId, x.Code }).IsUnique().HasFilter("[ValidTo] IS NULL").HasDatabaseName(DuplicateKeyConflictException.PostalZoneCode);
        builder.HasIndex(x => new { x.Code, x.Id }).HasDatabaseName("IX_PostalZones_Code");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.CountryPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PostalZones_CountryPlaceId");
        builder.HasOne(x => x.Source).WithMany().HasForeignKey(x => x.SourceLicenseId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PostalZones_SourceLicenseId");
    }

    public void Configure(EntityTypeBuilder<PostalZonePlaceRecord> builder)
    {
        builder.ToTable("PostalZonePlaces", MdmDbContext.GeographySchema);
        builder.HasKey(x => new { x.PostalZoneId, x.GeoPlaceId }).HasName("PK_PostalZonePlaces");
        builder.HasIndex(x => x.GeoPlaceId).HasDatabaseName("IX_PostalZonePlaces_GeoPlaceId");
        builder.HasOne<PostalZoneRecord>().WithMany(x => x.Places).HasForeignKey(x => x.PostalZoneId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PostalZonePlaces_PostalZoneId");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.GeoPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_PostalZonePlaces_GeoPlaceId");
    }
}

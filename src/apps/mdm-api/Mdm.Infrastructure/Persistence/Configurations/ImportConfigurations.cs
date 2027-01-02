using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Geography.Imports;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>Esquema físico de los lotes de importación, sus archivos y sus diferencias (MD-MDM-003 §5.7).</summary>
internal sealed class ImportConfiguration :
    IEntityTypeConfiguration<ImportBatchRecord>,
    IEntityTypeConfiguration<ImportFileRecord>,
    IEntityTypeConfiguration<ImportDiffRecord>
{
    private const int ActorLength = 100;
    private const int ReasonLength = 500;

    public void Configure(EntityTypeBuilder<ImportBatchRecord> builder)
    {
        builder.ToTable("ImportBatches", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_ImportBatches_StatusId", $"[StatusId] IN ({ReferenceColumns.IdsOf<ImportStatus>()})");
            table.HasCheckConstraint("CK_ImportBatches_FormatId", $"[FormatId] IN ({ReferenceColumns.IdsOf<ImportFormat>()})");
            table.HasCheckConstraint("CK_ImportBatches_PendingDecisionCount", "[PendingDecisionCount] >= 0");

            // La regla de las dos personas, también en la base (G-629).
            table.HasCheckConstraint("CK_ImportBatches_DecidedBy", "[DecidedBy] IS NULL OR [DecidedBy] <> [UploadedBy]");
            table.HasCheckConstraint("CK_ImportBatches_Version", "[Version] >= 1");
        });
        builder.HasKey(x => x.Id).HasName("PK_ImportBatches");
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.SourceVersion).HasMaxLength(GeographyColumns.VersionLength).IsRequired();
        builder.Property(x => x.CountryCode).HasMaxLength(2).IsFixedLength().IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation);
        builder.Property(x => x.FileName).HasMaxLength(260).IsRequired();
        builder.Property(x => x.FileSha256).HasColumnType("binary(32)").IsRequired();
        builder.Property(x => x.UploadedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.UploadedBy).HasMaxLength(ActorLength).UseCollation(ReferenceColumns.BinaryCollation).IsRequired();
        builder.Property(x => x.DecidedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.DecidedBy).HasMaxLength(ActorLength).UseCollation(ReferenceColumns.BinaryCollation);
        builder.Property(x => x.DecisionReason).HasMaxLength(ReasonLength);
        builder.Property(x => x.FailureReason).HasMaxLength(ReasonLength);
        builder.Property(x => x.Version).ValueGeneratedNever().IsConcurrencyToken();

        // Dos lotes sin terminar no llevan el mismo archivo. Si uno ya se aplicó, decide la subida: solo se admite si trae algo nuevo (D-126).
        builder.HasIndex(x => new { x.SourceLicenseId, x.FileSha256 })
            .IsUnique()
            .HasFilter("[StatusId] <> 4 AND [StatusId] <> 7 AND [StatusId] <> 8 AND [StatusId] <> 9")
            .HasDatabaseName(DuplicateKeyConflictException.GeoImportFile);
        builder.HasIndex(x => new { x.StatusId, x.UploadedAt }).HasDatabaseName("IX_ImportBatches_StatusId_UploadedAt");
        builder.HasOne(x => x.Source).WithMany().HasForeignKey(x => x.SourceLicenseId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ImportBatches_SourceLicenseId");
    }

    public void Configure(EntityTypeBuilder<ImportFileRecord> builder)
    {
        builder.ToTable("ImportFiles", MdmDbContext.GeographySchema);
        builder.HasKey(x => x.ImportId).HasName("PK_ImportFiles");
        builder.Property(x => x.ImportId).ValueGeneratedNever();
        builder.Property(x => x.Content).IsRequired();
        builder.HasOne<ImportBatchRecord>().WithOne().HasForeignKey<ImportFileRecord>(x => x.ImportId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ImportFiles_ImportId");
    }

    public void Configure(EntityTypeBuilder<ImportDiffRecord> builder)
    {
        builder.ToTable("ImportDiffs", MdmDbContext.GeographySchema, table =>
        {
            table.HasCheckConstraint("CK_ImportDiffs_KindId", $"[KindId] IN ({ReferenceColumns.IdsOf<DiffKind>()})");
            table.HasCheckConstraint("CK_ImportDiffs_DecisionId", $"[DecisionId] IS NULL OR [DecisionId] IN ({ReferenceColumns.IdsOf<DiffDecision>()})");
            table.HasCheckConstraint("CK_ImportDiffs_ApplyStatusId", $"[ApplyStatusId] IN ({ReferenceColumns.IdsOf<DiffApplyStatus>()})");
        });
        builder.HasKey(x => x.Id).HasName("PK_ImportDiffs").IsClustered(false);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.CodeValue).HasMaxLength(35).IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation);
        builder.Property(x => x.DecidedBy).HasMaxLength(ActorLength);
        builder.Property(x => x.ApplyError).HasMaxLength(ReasonLength);

        // Se leen y se aplican en el orden del archivo.
        builder.HasIndex(x => new { x.ImportId, x.LineNumber, x.Id }).IsUnique().IsClustered().HasDatabaseName("UX_ImportDiffs_ImportId_Line");
        builder.HasIndex(x => new { x.ImportId, x.KindId, x.LineNumber }).HasDatabaseName("IX_ImportDiffs_ImportId_KindId");
        builder.HasOne<ImportBatchRecord>().WithMany().HasForeignKey(x => x.ImportId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ImportDiffs_ImportId");
        builder.HasOne<GeoPlaceRecord>().WithMany().HasForeignKey(x => x.TargetPlaceId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_ImportDiffs_TargetPlaceId");
    }
}

/// <summary>Esquema físico de <c>mdm.OutboxMessages</c> (D-077).</summary>
internal sealed class OutboxMessageConfiguration : IEntityTypeConfiguration<OutboxMessageRecord>
{
    public void Configure(EntityTypeBuilder<OutboxMessageRecord> builder)
    {
        builder.ToTable("OutboxMessages", MdmDbContext.Schema);
        builder.HasKey(x => x.Position).HasName("PK_OutboxMessages");
        builder.Property(x => x.Position).ValueGeneratedOnAdd().UseIdentityColumn();
        builder.Property(x => x.Stream).HasMaxLength(20).IsUnicode(false).IsRequired();
        builder.Property(x => x.Type).HasMaxLength(100).IsUnicode(false).IsRequired();
        builder.Property(x => x.Key).HasMaxLength(50).IsUnicode(false).IsRequired();
        builder.Property(x => x.OccurredAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.PublishedAt).HasColumnType(AuditColumns.InstantType);
        builder.Property(x => x.LastError).HasMaxLength(500);
        builder.HasIndex(x => x.Position).HasFilter("[PublishedAt] IS NULL").HasDatabaseName("IX_OutboxMessages_Pending");
        builder.HasIndex(x => new { x.Stream, x.Key }).HasDatabaseName("IX_OutboxMessages_Stream_Key");
    }
}

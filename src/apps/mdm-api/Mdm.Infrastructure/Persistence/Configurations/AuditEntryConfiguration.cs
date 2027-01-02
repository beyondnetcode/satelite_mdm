using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Regional;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence.Configurations;

/// <summary>
/// Esquema físico de <c>mdm.AuditEntries</c> (ADR-0016). Sin claves foráneas a propósito: el asiento debe
/// sobrevivir a cualquier cambio de la fila que describe.
/// </summary>
internal sealed class AuditEntryConfiguration : IEntityTypeConfiguration<AuditEntryRecord>
{
    public const string TableName = "AuditEntries";
    public const int ActionLength = 64;
    public const int SubjectCodeLength = 50;
    public const int CorrelationIdLength = 100;

    /// <summary>Trigger que rechaza <c>UPDATE</c> y <c>DELETE</c> (D-139). Lo crea la migración <c>AuditoriaInmutable</c>: EF Core no genera triggers.</summary>
    public const string AppendOnlyTrigger = "TR_AuditEntries_AppendOnly";

    public void Configure(EntityTypeBuilder<AuditEntryRecord> builder)
    {
        // Cada asiento describe algo de un tenant (un socio, una ubicación) o un país, nunca los dos ni ninguno.
        builder.ToTable(TableName, MdmDbContext.Schema, table =>
        {
            table.HasCheckConstraint(
                "CK_AuditEntries_Subject",
                "([OrganizationId] IS NOT NULL AND [CountryCode] IS NULL)"
                + " OR ([OrganizationId] IS NULL AND [CountryCode] IS NOT NULL AND [BranchId] IS NULL)");
            table.HasTrigger(AppendOnlyTrigger);
        });

        builder.HasKey(x => x.Id).HasName("PK_AuditEntries");
        builder.Property(x => x.Id).ValueGeneratedNever();

        builder.Property(x => x.TenantId).IsRequired();
        builder.Property(x => x.Action).HasMaxLength(ActionLength).IsRequired();
        builder.Property(x => x.ActorId).HasMaxLength(AuditColumns.ActorLength).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(LifecycleReason.MaxLength);
        builder.Property(x => x.CountryCode).HasMaxLength(CountryCode.Length).IsFixedLength().IsUnicode(false).UseCollation(ReferenceColumns.BinaryCollation);
        // Sin restricción entre las tres: comprobarla recorrería toda la tabla con ella bloqueada, y una réplica anterior no las escribe.
        builder.Property(x => x.SubjectCode).HasMaxLength(SubjectCodeLength);
        builder.Property(x => x.CorrelationId).HasMaxLength(CorrelationIdLength);
        builder.Property(x => x.OccurredAt).HasColumnType(AuditColumns.InstantType).IsRequired();

        // Historia de lo que describe el asiento dentro de su tenant, en orden cronológico.
        builder.HasIndex(x => new { x.TenantId, x.OrganizationId, x.OccurredAt })
            .HasDatabaseName("IX_AuditEntries_TenantId_OrganizationId_OccurredAt");

        // Historia de la configuración regional de un país.
        builder.HasIndex(x => new { x.CountryCode, x.OccurredAt })
            .HasFilter("[CountryCode] IS NOT NULL")
            .HasDatabaseName("IX_AuditEntries_CountryCode_OccurredAt");
    }
}

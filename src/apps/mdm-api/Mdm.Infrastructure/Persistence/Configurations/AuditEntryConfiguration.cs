using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mdm.Domain.Organization.Tenant.Branch;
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

    public void Configure(EntityTypeBuilder<AuditEntryRecord> builder)
    {
        builder.ToTable(TableName, MdmDbContext.Schema);

        builder.HasKey(x => x.Id).HasName("PK_AuditEntries");
        builder.Property(x => x.Id).ValueGeneratedNever();

        builder.Property(x => x.OwnerTenantId).IsRequired();
        builder.Property(x => x.Action).HasMaxLength(ActionLength).IsRequired();
        builder.Property(x => x.OrganizationId).IsRequired();
        builder.Property(x => x.ActorId).HasMaxLength(AuditColumns.ActorLength).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(BranchLifecycleEntry.ReasonMaxLength);
        builder.Property(x => x.OccurredAt).HasColumnType(AuditColumns.InstantType).IsRequired();

        // Historia de una organización dentro de su tenant, en orden cronológico.
        builder.HasIndex(x => new { x.OwnerTenantId, x.OrganizationId, x.OccurredAt })
            .HasDatabaseName("IX_AuditEntries_OwnerTenantId_OrganizationId_OccurredAt");
    }
}

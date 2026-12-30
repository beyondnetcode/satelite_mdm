using Mdm.Infrastructure.Persistence.Records;
using BeyondNetCode.Shell.Ddd.ValueObjects.Audit;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Auditoría del agregado (<c>AuditProps</c> de las shells) hacia y desde las columnas de su fila.</summary>
internal static class AuditMapper
{
    public static AuditProps ToProps(AuditedRecord record) => new()
    {
        CreatedBy = record.CreatedBy,
        CreatedAt = Instants.ToUtcDateTime(record.CreatedAt),
        UpdatedBy = record.UpdatedBy,
        UpdatedAt = Instants.ToUtcDateTime(record.UpdatedAt),
        TimeSpan = record.AuditTimeSpan,
    };

    public static void Apply(AuditProps audit, AuditedRecord record)
    {
        record.CreatedBy = audit.CreatedBy;
        record.CreatedAt = Instants.ToOffset(audit.CreatedAt);
        record.UpdatedBy = audit.UpdatedBy;
        record.UpdatedAt = Instants.ToOffset(audit.UpdatedAt);
        record.AuditTimeSpan = audit.TimeSpan ?? string.Empty;
    }
}

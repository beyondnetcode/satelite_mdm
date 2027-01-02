using Mdm.Application.Common;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Pista de auditoría sobre <c>mdm.AuditEntries</c> (ADR-0016): solo añade al <c>DbContext</c> de la
/// petición, de modo que el asiento se confirma en la misma transacción que el agregado. No hay ruta de
/// modificación ni de borrado, y el <c>DbContext</c> y la propia tabla rechazan ambas. El tenant lo sella el contexto.
/// </summary>
internal sealed class SqlServerAuditTrail(MdmDbContext dbContext, TimeProvider clock) : IAuditTrail
{
    public void Append(AuditEntry entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        var now = clock.GetUtcNow();
        dbContext.AuditEntries.Add(new AuditEntryRecord
        {
            Id = Guid.NewGuid(),
            Action = entry.Action,
            OrganizationId = entry.OrganizationId,
            BranchId = entry.BranchId,
            CountryCode = entry.CountryCode,
            SubjectCode = entry.Change?.SubjectCode,
            ValuesBefore = entry.Change?.Before,
            ValuesAfter = entry.Change?.After,
            ActorId = entry.ActorId,
            Reason = entry.Reason,
            CorrelationId = entry.CorrelationId,
            // datetimeoffset(3): se trunca aquí para que lo leído sea igual a lo escrito.
            OccurredAt = now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMillisecond)),
        });
    }
}

namespace Mdm.Application.Common;

using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>
/// Quién actúa en la petición y dónde queda constancia: el sujeto autenticado y la pista de auditoría de
/// solo inserción. Van juntos porque toda escritura los necesita.
/// </summary>
internal sealed class RequestAudit
{
    private readonly ICurrentUser _currentUser;
    private readonly IAuditTrail _auditTrail;

    public RequestAudit(ICurrentUser currentUser, IAuditTrail auditTrail)
    {
        _currentUser = currentUser;
        _auditTrail = auditTrail;
    }

    /// <summary>Actor de la petición, o <c>auth.user_required</c> si no hay sesión.</summary>
    public Result<ActorId> Actor() =>
        string.IsNullOrWhiteSpace(_currentUser.ActorId)
            ? Result<ActorId>.Failure(ApplicationErrors.UserRequired)
            : Result<ActorId>.Success(ActorId.Create(_currentUser.ActorId));

    /// <summary>Añade el asiento a la unidad de trabajo en curso (se escribe con ella).</summary>
    public void Record(AuditEntry entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        _auditTrail.Append(entry with
        {
            Reason = string.IsNullOrWhiteSpace(entry.Reason) ? null : entry.Reason.Trim(),
            CorrelationId = _currentUser.CorrelationId,
        });
    }
}

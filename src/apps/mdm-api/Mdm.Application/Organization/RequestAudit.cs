namespace Mdm.Application.Organization;

using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>
/// Quién actúa en la petición, desde qué sede y dónde queda constancia: el sujeto autenticado, la sede
/// seleccionada opcional y la pista de auditoría de solo inserción. Van juntos porque toda escritura los
/// necesita.
/// </summary>
internal sealed class RequestAudit
{
    private readonly ICurrentUser _currentUser;
    private readonly IAuditTrail _auditTrail;
    private readonly IBranchContext _branchContext;

    public RequestAudit(ICurrentUser currentUser, IAuditTrail auditTrail, IBranchContext branchContext)
    {
        _currentUser = currentUser;
        _auditTrail = auditTrail;
        _branchContext = branchContext;
    }

    /// <summary>Actor de la petición, o <c>auth.user_required</c> si no hay sesión.</summary>
    public Result<ActorId> Actor() => TenantMutationExecutor.ActorOf(_currentUser);

    /// <summary>
    /// <c>true</c> si la operación va a una sede concreta y la petición tiene seleccionada otra: con sede
    /// seleccionada, las demás sedes del tenant no existen para quien actúa.
    /// </summary>
    public bool IsOutsideSelectedBranch(Guid? targetBranchId) =>
        targetBranchId is { } target
        && _branchContext.SelectedBranchId is { } selected
        && target != selected;

    /// <summary>Añade el asiento a la unidad de trabajo en curso (se escribe con ella).</summary>
    public void Record(AuditEntry entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        _auditTrail.Append(entry with { Reason = string.IsNullOrWhiteSpace(entry.Reason) ? null : entry.Reason.Trim() });
    }
}

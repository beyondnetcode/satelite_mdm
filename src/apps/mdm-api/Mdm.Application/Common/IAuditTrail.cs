namespace Mdm.Application.Common;

/// <summary>
/// Una acción de escritura sobre el maestro de organización: qué se hizo, sobre qué, quién y por qué.
/// El tenant del llamante y el instante los sella la persistencia, no el llamador.
/// </summary>
/// <param name="Action">Acción estable, p. ej. <c>tenant.suspended</c>.</param>
/// <param name="OrganizationId">Organización afectada.</param>
/// <param name="BranchId">Sede afectada, si la acción es de una sede.</param>
/// <param name="ActorId">Sujeto autenticado (<c>sub</c> del portador).</param>
/// <param name="Reason">Motivo declarado por el usuario, si lo dio.</param>
public sealed record AuditEntry(string Action, Guid OrganizationId, Guid? BranchId, string ActorId, string? Reason);

/// <summary>
/// Pista de auditoría de solo inserción (ADR-0016). Se guarda en la misma transacción que el agregado:
/// no hay cambio sin su asiento ni asiento sin su cambio. No expone modificar ni borrar.
/// </summary>
public interface IAuditTrail
{
    /// <summary>Añade el asiento a la unidad de trabajo en curso; se escribe al confirmarla.</summary>
    void Append(AuditEntry entry);
}

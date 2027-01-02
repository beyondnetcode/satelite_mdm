namespace Mdm.Application.Common;

/// <summary>
/// Una acción de escritura: qué se hizo, sobre qué, quién y por qué. Nombra lo afectado por su
/// identificador o, si es la configuración regional de un país, por su código (<see cref="CountryCode"/>); siempre por uno de los dos.
/// El tenant del llamante y el instante los sella la persistencia, no el llamador. Los asientos <c>tenant.*</c> y <c>branch.*</c> anteriores a
/// D-095 son del modelo de organizaciones retirado; se conservan (ADR-0016).
/// </summary>
/// <param name="Action">Acción estable, p. ej. <c>party.suspended</c>.</param>
/// <param name="OrganizationId">Socio de negocio (<c>party.*</c>, <c>establishment.*</c>), relación entre dos socios (<c>party_relationship.*</c>), tipo de relación (<c>relationship_kind.*</c>), referencia externa (<c>external_reference.*</c>), unidad de negocio (<c>business_unit.*</c>), ubicación (<c>location.*</c>), sistema externo (<c>external_system.*</c>), moneda (<c>currency.*</c>), unidad de medida (<c>unit_of_measure.*</c>), categoría de servicio (<c>service_category.*</c>), servicio (<c>service.*</c>) o lote de importación (<c>geo.import.*</c>) afectados; en <c>*.republish_requested</c>, la propia republicación; o <c>null</c> si la acción es sobre un país.</param>
/// <param name="BranchId">En un socio, la parte afectada: identificador, rol, clasificación, sede o asignación de una unidad de negocio; en una ubicación, su identificador; en un servicio, el tratamiento tributario; en <c>location.republish_requested</c>, el tenant, si es uno.</param>
/// <param name="ActorId">Sujeto autenticado (<c>sub</c> del portador).</param>
/// <param name="Reason">Motivo declarado por el usuario, si lo dio.</param>
public sealed record AuditEntry(string Action, Guid? OrganizationId, Guid? BranchId, string ActorId, string? Reason)
{
    /// <summary>Código ISO del país afectado (D-069), si la acción es sobre su configuración regional.</summary>
    public string? CountryCode { get; init; }

    /// <summary>Lo que cambió, en las acciones que lo guardan: hoy, las de los códigos tributarios (G-805).</summary>
    public AuditedChange? Change { get; init; }

    /// <summary>Petición que hizo el cambio; lo pone <see cref="RequestAudit"/>, no el llamador (G-670).</summary>
    public string? CorrelationId { get; init; }
}

/// <summary>Qué había antes y qué quedó, en JSON. Lo escribe quien conoce el dato; la pista solo lo guarda.</summary>
/// <param name="SubjectCode">Código legible de lo afectado, p. ej. <c>PE-037</c>.</param>
/// <param name="Before">Los valores anteriores; nulo en un alta.</param>
/// <param name="After">Los valores que quedan.</param>
public sealed record AuditedChange(string SubjectCode, string? Before, string After);

/// <summary>
/// Pista de auditoría de solo inserción (ADR-0016). Se guarda en la misma transacción que el agregado:
/// no hay cambio sin su asiento ni asiento sin su cambio. No expone modificar ni borrar.
/// </summary>
public interface IAuditTrail
{
    /// <summary>Añade el asiento a la unidad de trabajo en curso; se escribe al confirmarla.</summary>
    void Append(AuditEntry entry);
}

namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>
/// Fila de <c>mdm.ExternalReferences</c>: el código que un sistema externo da a una Party, a una de sus sedes o roles, o a un servicio. Lleva una
/// columna por clase de objeto, para que cada una tenga su clave foránea.
/// </summary>
public sealed class ExternalReferenceRecord : AuditedRecord, ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public Guid ExternalSystemId { get; set; }

    public string? SystemInstance { get; set; }

    public string ExternalObjectType { get; set; } = string.Empty;

    public string ExternalKey { get; set; } = string.Empty;

    /// <summary>Un solo valor de <see cref="Domain.ExternalSystems.ExternalObjectKinds"/>.</summary>
    public byte ObjectKind { get; set; }

    /// <summary>La Party, o la dueña de la sede o del rol; nula si es de un servicio.</summary>
    public Guid? PartyId { get; set; }

    public Guid? EstablishmentId { get; set; }

    public Guid? PartyRoleId { get; set; }

    public Guid? ServiceId { get; set; }

    public byte StatusId { get; set; }

    /// <summary>La última versión que confirmó el otro sistema. Hoy siempre nula: MDM no le envía nada.</summary>
    public long? LastSyncedVersion { get; set; }

    public long Version { get; set; }
}

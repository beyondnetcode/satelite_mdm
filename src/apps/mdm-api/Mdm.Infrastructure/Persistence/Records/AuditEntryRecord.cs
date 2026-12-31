namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>
/// Fila de <c>mdm.AuditEntries</c>: asiento de la pista de auditoría de solo inserción (ADR-0016). El
/// <c>DbContext</c> rechaza modificarla o borrarla; que el motor también lo impida está pendiente (G-670).
/// </summary>
public sealed class AuditEntryRecord
{
    public Guid Id { get; set; }

    /// <summary>Tenant de la suite del actor (ADR-0010); lo sella el <c>DbContext</c>.</summary>
    public Guid TenantId { get; set; }

    public string Action { get; set; } = string.Empty;

    /// <summary>Socio, ubicación o lote afectado; nulo si el asiento es de un país.</summary>
    public Guid? OrganizationId { get; set; }

    public Guid? BranchId { get; set; }

    /// <summary>Código ISO del país cuya configuración regional cambió (D-069); nulo si el asiento es de un tenant.</summary>
    public string? CountryCode { get; set; }

    public string ActorId { get; set; } = string.Empty;

    public string? Reason { get; set; }

    public DateTimeOffset OccurredAt { get; set; }
}

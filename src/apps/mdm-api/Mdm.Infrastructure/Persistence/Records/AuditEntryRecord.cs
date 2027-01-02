namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>
/// Fila de <c>mdm.AuditEntries</c>: asiento de la pista de auditoría de solo inserción (ADR-0016). Rechazan
/// modificarla o borrarla el <c>DbContext</c> y, aunque se entre por otra vía, el trigger <c>TR_AuditEntries_AppendOnly</c> (D-139).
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

    /// <summary>Código legible de lo afectado. Nulo en los asientos que no guardan valores y en los anteriores a D-135.</summary>
    public string? SubjectCode { get; set; }

    /// <summary>Los valores anteriores, en JSON; nulo en un alta.</summary>
    public string? ValuesBefore { get; set; }

    /// <summary>Los que quedaron, en JSON.</summary>
    public string? ValuesAfter { get; set; }

    public string ActorId { get; set; } = string.Empty;

    public string? Reason { get; set; }

    /// <summary>Petición que hizo el cambio; nulo en los asientos anteriores a D-139.</summary>
    public string? CorrelationId { get; set; }

    public DateTimeOffset OccurredAt { get; set; }
}

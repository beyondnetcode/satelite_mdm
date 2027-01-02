namespace Mdm.Application.Services.DTOs;

using System.Text.Json.Serialization;

/// <summary>Un tratamiento tributario; <c>IsCurrent</c>, el día en que se pregunta.</summary>
public sealed record TaxTreatmentDto(
    Guid Id, string CountryCode, string TaxAffectationTypeCode, string? DetractionCode, DateOnly ValidFrom, DateOnly? ValidTo, bool IsCurrent);

/// <summary>Un uso con sus tratamientos.</summary>
public sealed record ServiceUsageDto(
    string Kind, string Status, string? RequiredSupplierRoleTypeCode, bool EverActivated, IReadOnlyList<TaxTreatmentDto> TaxTreatments);

/// <summary>Un uso en el listado.</summary>
public sealed record ServiceUsageSummaryDto(string Kind, string Status, string? RequiredSupplierRoleTypeCode)
{
    /// <summary>Solo con <c>include=taxTreatments</c>.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<TaxTreatmentDto>? TaxTreatments { get; init; }
}

/// <summary>La solicitud de activación pendiente.</summary>
public sealed record ActivationRequestDto(string RequestedBy, DateTimeOffset RequestedAt, string? Comment)
{
    /// <summary>Quién cambió el borrador: no puede aprobarla ni rechazarla, como tampoco quien lo dio de alta o la pidió (D-129).</summary>
    public IReadOnlyList<string> EditedBy { get; init; } = [];
}

/// <summary>Ficha de un servicio (S-03 de API-MDM-004).</summary>
public sealed record ServiceDto(Guid Id, string Code, string Name, string Status, long Version)
{
    public string? InvoiceDescription { get; init; }

    public required string CategoryCode { get; init; }

    public required string UnitOfMeasureCode { get; init; }

    public string? AdditionalDataProfileCode { get; init; }

    public bool IsIntegratedLogisticsService { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public bool IsCurrent { get; init; }

    public IReadOnlyList<ServiceUsageDto> Usages { get; init; } = [];

    public ActivationRequestDto? ActivationRequest { get; init; }

    public DateTimeOffset? FirstActivatedAt { get; init; }

    /// <summary>Quién aprobó la primera activación.</summary>
    public string? ActivatedBy { get; init; }

    /// <summary>Quién la había pedido.</summary>
    public string? ActivationRequestedBy { get; init; }

    public DateTimeOffset CreatedAt { get; init; }

    public string CreatedBy { get; init; } = string.Empty;

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Fila del listado (S-01).</summary>
public sealed record ServiceSummaryDto(Guid Id, string Code, string Name, string Status, long Version)
{
    public required string CategoryCode { get; init; }

    public required string UnitOfMeasureCode { get; init; }

    public string? AdditionalDataProfileCode { get; init; }

    public bool IsIntegratedLogisticsService { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public bool IsCurrent { get; init; }

    public IReadOnlyList<ServiceUsageSummaryDto> Usages { get; init; } = [];

    public bool ActivationPending { get; init; }

    public DateTimeOffset? FirstActivatedAt { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }
}

/// <summary>Página de S-01; el total, solo por desplazamiento.</summary>
public sealed record ServicePageDto(IReadOnlyList<ServiceSummaryDto> Items, string? NextCursor, bool HasMore)
{
    public int? TotalCount { get; init; }
}

/// <summary>Un asiento del historial (S-21).</summary>
public sealed record ServiceHistoryEntryDto(string EventType, long Version, DateTimeOffset OccurredAt, string Actor)
{
    public string? Reason { get; init; }

    public string? Comment { get; init; }

    public string? UsageKind { get; init; }

    public Guid? TaxTreatmentId { get; init; }
}

/// <summary>Página de S-21.</summary>
public sealed record ServiceHistoryPageDto(IReadOnlyList<ServiceHistoryEntryDto> Items, string? NextCursor, bool HasMore);

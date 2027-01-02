namespace Mdm.Application.Services.DTOs;

/// <summary>
/// Con qué empresa y unidad de negocio se usa un uso del servicio (S-25). <c>ServiceVersion</c> es la de la siguiente escritura. Sin nombres: salen de
/// Socios. <c>DisplayStatus</c>, <c>IsCurrent</c> e <c>IsEffective</c> se calculan en <c>AsOf</c>; cuenta mientras la empresa opere esa unidad.
/// </summary>
public record UsageAssignmentDto(Guid Id, Guid ServiceId, long ServiceVersion, string UsageKind)
{
    public required Guid PartyId { get; init; }

    public required string PartyCode { get; init; }

    public required string BusinessUnitCode { get; init; }

    public required string Status { get; init; }

    public required string DisplayStatus { get; init; }

    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public DateOnly AsOf { get; init; }

    public bool IsCurrent { get; init; }

    public bool IsEffective { get; init; }

    public DateTimeOffset? EndedAt { get; init; }

    public string? EndedBy { get; init; }

    public string? EndReason { get; init; }

    public DateTimeOffset CreatedAt { get; init; }

    public required string CreatedBy { get; init; }
}

/// <summary>Fila de S-28: la asociación con los datos mínimos de su servicio.</summary>
public sealed record UsageAssignmentSearchDto : UsageAssignmentDto
{
    [System.Diagnostics.CodeAnalysis.SetsRequiredMembers]
    public UsageAssignmentSearchDto(UsageAssignmentDto assignment, string serviceCode, string serviceStatus)
        : base(assignment)
    {
        ServiceCode = serviceCode;
        ServiceStatus = serviceStatus;
    }

    public string ServiceCode { get; }

    public string ServiceStatus { get; }
}

/// <summary>Página de S-28, sin total.</summary>
public sealed record UsageAssignmentPageDto(IReadOnlyList<UsageAssignmentSearchDto> Items, string? NextCursor, bool HasMore);

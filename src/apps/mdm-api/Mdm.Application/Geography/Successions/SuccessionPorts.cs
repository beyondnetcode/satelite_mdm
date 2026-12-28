namespace Mdm.Application.Geography.Successions;

using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Domain.Geography.Successions;

/// <summary>Una sucesión en la lista. <c>AffectedAddressCount</c> cuenta solo las direcciones del tenant que pregunta.</summary>
public record SuccessionSummaryDto(Guid Id, string Type, string Status, string LegalAct, DateOnly EffectiveOn)
{
    public int ParticipantCount { get; init; }

    public int AppliedParticipantCount { get; init; }

    public int? AffectedAddressCount { get; init; }

    public long Version { get; init; }
}

/// <summary>Un participante y en qué va su cambio.</summary>
public sealed record ParticipantDto(Guid Id, PlaceRefDto Place, string Role)
{
    public Guid PlaceId => Place.Id;

    public bool? Continues { get; init; }

    public Guid? NewParentId { get; init; }

    public CodeRefDto? NewCode { get; init; }

    public string? NewOfficialName { get; init; }

    public DateTimeOffset? AppliedAt { get; init; }

    public int Attempts { get; init; }

    public DateTimeOffset? FailedAt { get; init; }

    public string? FailureReason { get; init; }
}

/// <summary>SU-03.</summary>
public sealed record SuccessionDto : SuccessionSummaryDto
{
    public SuccessionDto(SuccessionSummaryDto summary)
        : base(summary)
    {
    }

    public string? Note { get; init; }

    public IReadOnlyList<ParticipantDto> Participants { get; init; } = [];

    public DateTimeOffset ProposedAt { get; init; }

    public required string ProposedBy { get; init; }

    public DateTimeOffset? DecidedAt { get; init; }

    public string? DecidedBy { get; init; }

    public string? DecisionReason { get; init; }
}

/// <summary>
/// Una dirección cuyo lugar cambia, por sus identificadores y nunca con su calle. <c>ReviewId</c> es el de su dueño: la sede o la ubicación.
/// <c>Version</c> es la de la decisión: 1 si aún no hay.
/// </summary>
public sealed record AffectedAddressDto(Guid ReviewId, string OwnerType, Guid CurrentPlaceId, IReadOnlyList<Guid> CandidatePlaceIds, string ReviewStatus)
{
    public Guid? PartyId { get; init; }

    public Guid? EstablishmentId { get; init; }

    public Guid? LocationId { get; init; }

    /// <summary>El código de la sede o de la ubicación, para reconocerla.</summary>
    public required string Code { get; init; }

    public Guid? TargetPlaceId { get; init; }

    public DateTimeOffset? ResolvedAt { get; init; }

    public string? ResolvedBy { get; init; }

    public string? Reason { get; init; }

    public long Version { get; init; }
}

/// <summary>Filtros de SU-01 ya validados.</summary>
public sealed record SuccessionFilter
{
    public SuccessionStatus? Status { get; init; }

    public SuccessionType? Type { get; init; }

    public Guid? PlaceId { get; init; }

    public DateOnly? EffectiveFrom { get; init; }

    public DateOnly? EffectiveTo { get; init; }
}

/// <summary>Última sucesión entregada.</summary>
public sealed record SuccessionPosition(DateOnly EffectiveOn, Guid Id);

/// <summary>Última dirección entregada.</summary>
public sealed record AddressPosition(Guid ReviewId);

/// <summary>
/// Lectura de las sucesiones. Son de la plataforma; las direcciones afectadas y sus decisiones, no: siempre son las del tenant de la
/// petición. No se guarda una lista de afectadas: sale de las direcciones que apuntan hoy a los lugares que cambian.
/// </summary>
public interface ISuccessionReadStore
{
    /// <summary>De la fecha de efecto más reciente a la más antigua.</summary>
    Task<StorePage<SuccessionSummaryDto, SuccessionPosition>> ListAsync(SuccessionFilter filter, StoreSlice<SuccessionPosition> slice, CancellationToken ct);

    Task<SuccessionDto?> GetAsync(Guid id, CancellationToken ct);

    Task<bool> ExistsAsync(Guid id, CancellationToken ct);

    Task<StorePage<AffectedAddressDto, AddressPosition>> ListAffectedAsync(
        (Guid SuccessionId, AddressReviewStatus? Status) filter, StoreSlice<AddressPosition> slice, CancellationToken ct);

    /// <summary>Nulo si esa dirección no está afectada o es de otro tenant.</summary>
    Task<AffectedAddressDto?> FindAffectedAsync(Guid successionId, Guid reviewId, CancellationToken ct);

    /// <summary>Las del tenant de la petición y, solo en número, las de los demás.</summary>
    Task<(int Own, int Others)> CountAffectedAsync(Guid successionId, CancellationToken ct);
}

/// <summary>La decisión de un tenant sobre una dirección suya.</summary>
public sealed record AddressReview(Guid SuccessionId, Guid ReviewId, AddressOwnerType OwnerType, AddressReviewDecision Decision)
{
    public Guid? TargetPlaceId { get; init; }

    public DateTimeOffset ResolvedAt { get; init; }

    public required string ResolvedBy { get; init; }

    public string? Reason { get; init; }
}

public interface ISuccessionRepository
{
    Task<Succession?> GetAsync(Guid id, CancellationToken ct);

    /// <summary>Lo que hace falta saber de los lugares que nombra.</summary>
    Task<SuccessionFacts> DescribeAsync(SuccessionState state, CancellationToken ct);

    Task AddAsync(Succession succession, CancellationToken ct);

    Task UpdateAsync(Succession succession, CancellationToken ct);

    Task AddReviewAsync(AddressReview review, CancellationToken ct);
}

namespace Mdm.Application.Parties.DTOs;

/// <summary>Punto propio del lugar, en WGS 84.</summary>
public sealed record FillingPointDto(decimal Latitude, decimal Longitude, int? GeofenceRadiusMeters);

/// <summary>Zona de un lugar de llenado (F-15).</summary>
public sealed record FillingZoneDto(Guid Id, string Code, string Name, string Status)
{
    public int? MaxSimultaneousContainers { get; init; }

    public string? Observations { get; init; }
}

/// <summary>Lugar de llenado con sus zonas (F-01, F-02 y F-12 a F-14).</summary>
public sealed record FillingSiteDto(Guid Id, Guid PartyId, Guid EstablishmentId, string Code, string Name)
{
    public required string KindCode { get; init; }

    public required string Status { get; init; }

    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public bool IsCurrent { get; init; }

    public FillingPointDto? Location { get; init; }

    /// <summary>La ubicación registrada donde está.</summary>
    public Guid? LocationId { get; init; }

    public string? AccessReference { get; init; }

    public int? MaxSimultaneousContainers { get; init; }

    public bool AcceptsReefer { get; init; }

    public bool AcceptsDangerousGoods { get; init; }

    /// <summary>Siempre vacía: MDM aún no tiene el catálogo de clases IMO (G-801).</summary>
    public IReadOnlyList<string> AcceptedDangerousGoodsCodes { get; } = [];

    public string? ScheduleNotes { get; init; }

    public string? Observations { get; init; }

    public DateTimeOffset? ClosedAt { get; init; }

    public string? ClosedBy { get; init; }

    public IReadOnlyList<FillingZoneDto> Zones { get; init; } = [];

    public DateTimeOffset CreatedAt { get; init; }

    public string CreatedBy { get; init; } = string.Empty;

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Página por cursor.</summary>
public sealed record FillingSitePageDto(IReadOnlyList<FillingSiteDto> Items, string? NextCursor, bool HasMore);

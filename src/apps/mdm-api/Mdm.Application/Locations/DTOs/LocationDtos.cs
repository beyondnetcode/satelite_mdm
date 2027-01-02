namespace Mdm.Application.Locations.DTOs;

using Mdm.Application.Geography.DTOs;

// La lectura de una ubicación tiene la forma del contrato API-MDM-007: la presentación la publica tal cual.

/// <summary>Lo mínimo del lugar de una dirección.</summary>
public sealed record AddressPlaceDto(Guid Id, string OfficialName, CodeRefDto CanonicalCode);

/// <summary>Lo mínimo de una ubicación, para nombrarla donde se usa.</summary>
public sealed record LocationRefDto(Guid Id, string Code, string Name);

/// <summary>Las líneas de la dirección; <c>FormattedLines</c>, escrita como en su país.</summary>
public sealed record LocationAddressDto(string Line1)
{
    public string? Line2 { get; init; }

    public string? LocalityText { get; init; }

    public string? AdministrativeAreaText { get; init; }

    public string? PostalCode { get; init; }

    public string? Reference { get; init; }

    public IReadOnlyList<string> FormattedLines { get; init; } = [];
}

/// <summary>Punto en WGS 84.</summary>
public sealed record GeoPointDto(decimal Latitude, decimal Longitude, decimal? ElevationMeters, string Precision)
{
    public required string Source { get; init; }

    /// <summary>Solo en uno geocodificado.</summary>
    public string? SourceCode { get; init; }

    /// <summary>Qué permite su fuente y qué texto hay que mostrar con el punto.</summary>
    public PointLicenseDto? License { get; init; }

    public required DateTimeOffset CapturedAt { get; init; }
}

/// <summary>Licencia de la fuente de un punto.</summary>
public sealed record PointLicenseDto(string SourceCode, string Authority, string Name, string? Url, string? AttributionText);

/// <summary>Un punto propuesto para una dirección. No está guardado: lo elige una persona.</summary>
public sealed record PointProposalDto(decimal Latitude, decimal Longitude, string Precision, string Label)
{
    /// <summary>Cuánto coincide con lo escrito, de 0 a 1; nulo si el proveedor no lo dice.</summary>
    public decimal? Confidence { get; init; }

    /// <summary>Calculado entre dos números vecinos, no el de esa puerta.</summary>
    public bool IsEstimated { get; init; }
}

/// <summary>Propuestas y la licencia con la que se guardaría cualquiera de ellas.</summary>
public sealed record PointProposalsDto(IReadOnlyList<PointProposalDto> Items, PointLicenseDto License);

public sealed record LocationIdentifierDto(Guid IdentifierId, string Scheme, string Value, Guid? ExternalSystemId)
{
    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public bool IsCurrent { get; init; }
}

/// <summary>Ubicación, en la ficha y en el listado. <c>IsUsable</c>: activa y vigente el día de la consulta, admite usos nuevos.</summary>
public sealed record LocationDto(Guid Id, string Code, string Name, string LocationTypeCode)
{
    public required string CountryCode { get; init; }

    public required string Status { get; init; }

    public long Version { get; init; }

    public Guid? GeoPlaceId { get; init; }

    public AddressPlaceDto? GeoPlace { get; init; }

    public LocationAddressDto? Address { get; init; }

    public GeoPointDto? Point { get; init; }

    public Guid? ParentLocationId { get; init; }

    public LocationRefDto? Parent { get; init; }

    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public bool IsUsable { get; init; }

    public IReadOnlyList<LocationIdentifierDto> Identifiers { get; init; } = [];

    public required DateTimeOffset CreatedAt { get; init; }

    public required string CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Página por cursor.</summary>
public sealed record LocationPageDto(IReadOnlyList<LocationDto> Items, string? NextCursor, bool HasMore);

/// <summary>Quién usa la ubicación. Las sedes de los socios y sus lugares de llenado; <c>Kind</c> los distingue.</summary>
public sealed record LocationUseDto(string Kind, Guid Id, string Code, string Name)
{
    public const string Establishment = "ESTABLISHMENT";
    public const string FillingSite = "FILLING_SITE";

    public bool IsActive { get; init; }

    public Guid PartyId { get; init; }

    public string PartyCode { get; init; } = string.Empty;

    public string PartyLegalName { get; init; } = string.Empty;
}

/// <summary>Una ubicación que podría ser el mismo sitio, y en qué coincide.</summary>
public sealed record LocationCandidateDto(LocationDto Location, IReadOnlyList<string> MatchedBy);

/// <summary>Las que más se parecen, hasta <see cref="LocationLikeness.MaxCandidates"/>. <c>HasMore</c>: hay más que no vienen.</summary>
public sealed record LocationCandidatesDto(IReadOnlyList<LocationCandidateDto> Items, bool HasMore);

public sealed record LocationTypeDto(string Code, string Name, bool IsActive);

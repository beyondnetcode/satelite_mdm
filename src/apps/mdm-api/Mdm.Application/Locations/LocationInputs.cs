namespace Mdm.Application.Locations;

using Mdm.Application.Geography.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;

/// <summary>Las líneas de la dirección recibidas. El país y el lugar van en la ubicación.</summary>
public sealed record LocationAddressInput(string? Line1)
{
    public string? Line2 { get; init; }

    public string? LocalityText { get; init; }

    public string? AdministrativeAreaText { get; init; }

    public string? PostalCode { get; init; }

    public string? Reference { get; init; }

    internal AddressLines ToLines() => new((Line1 ?? string.Empty).Trim())
    {
        Line2 = DomainGuards.NormalizeOptionalText(Line2),
        LocalityText = DomainGuards.NormalizeOptionalText(LocalityText),
        AdministrativeAreaText = DomainGuards.NormalizeOptionalText(AdministrativeAreaText),
        PostalCode = DomainGuards.NormalizeOptionalText(PostalCode),
        Reference = DomainGuards.NormalizeOptionalText(Reference),
    };
}

/// <summary>Punto recibido. Sin <c>CapturedAt</c>, ahora.</summary>
public sealed record GeoPointInput(decimal? Latitude, decimal? Longitude, string? Precision, string? Source)
{
    public decimal? ElevationMeters { get; init; }

    /// <summary>Solo con <c>Geocoded</c>: la fuente que dio LO-12.</summary>
    public string? SourceCode { get; init; }

    public DateTimeOffset? CapturedAt { get; init; }

    internal GeoPoint ToPoint(DateTimeOffset now) => new(decimal.Round(Latitude ?? 0, GeoPoint.Decimals), decimal.Round(Longitude ?? 0, GeoPoint.Decimals))
    {
        ElevationMeters = ElevationMeters is { } meters ? decimal.Round(meters, 2) : null,
        Precision = GeographyLiterals.Find<GeoPrecision>(Precision)!,
        Source = GeographyLiterals.Find<GeoPointSource>(Source)!,
        SourceCode = DomainGuards.NormalizeOptionalText(SourceCode),
        CapturedAt = CapturedAt ?? now,
    };
}

/// <summary>Datos de una ubicación recibidos. Sin <c>ValidFrom</c> vale desde hoy.</summary>
public sealed record LocationInput(string? Name, string? LocationTypeCode, string? CountryCode)
{
    public Guid? GeoPlaceId { get; init; }

    public LocationAddressInput? Address { get; init; }

    public GeoPointInput? Point { get; init; }

    public Guid? ParentLocationId { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    internal LocationData ToData(DateOnly today, DateTimeOffset now) =>
        new((Name ?? string.Empty).Trim(), (LocationTypeCode ?? string.Empty).Trim(), CountryCode ?? string.Empty)
        {
            GeoPlaceId = GeoPlaceId,
            Lines = Address?.ToLines(),
            Point = Point?.ToPoint(now),
            ParentLocationId = ParentLocationId,
            Validity = new Validity(ValidFrom ?? today, ValidTo),
        };

    /// <summary>Lo que Geografía dice del país y del lugar; los textos libres solo valen sin lugar.</summary>
    internal AddressFacts FactsOf(AddressGeography geography) => new()
    {
        HasLadder = geography.HasLadder,
        Format = geography.Format,
        Place = geography.Place is not { } place
            ? null
            : new AddressPlace(place.CountryCode, place.Self.Status == PlaceStatus.Active.Name, geography.IsAddressLevel),
        TextsContradictPlace = GeoPlaceId is not null
            && !(string.IsNullOrWhiteSpace(Address?.LocalityText) && string.IsNullOrWhiteSpace(Address?.AdministrativeAreaText)),
    };
}

/// <summary>Identificador recibido. El valor se guarda como llega, sin espacios alrededor: en un ERP los guiones y las mayúsculas cuentan.</summary>
public sealed record LocationIdentifierInput(string? Scheme, string? Value, Guid? ExternalSystemId = null)
{
    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    internal LocationIdentifierKey ToKey() => new(Scheme ?? string.Empty, (Value ?? string.Empty).Trim(), ExternalSystemId);

    internal Validity ToValidity(DateOnly today) => new(ValidFrom ?? today, ValidTo);
}

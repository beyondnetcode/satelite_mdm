namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>Fila de <c>mdm.LocationTypes</c>: catálogo de la plataforma.</summary>
public sealed class LocationTypeRecord : PartyCatalogRecord;

/// <summary>Fila de <c>mdm.Locations</c>: un sitio del tenant, con su dirección y su punto si los tiene.</summary>
public sealed class LocationRecord : AuditedRecord, ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string TypeCode { get; set; } = string.Empty;

    public string CountryCode { get; set; } = string.Empty;

    public Guid? GeoPlaceId { get; set; }

    /// <summary>Cuándo se le puso ese lugar. Nulo sin lugar o si es anterior a que se guardara (G-814).</summary>
    public DateTimeOffset? PlacedAt { get; set; }

    public Guid? ParentLocationId { get; set; }

    public DateOnly ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public byte StatusId { get; set; }

    public long Version { get; set; }

    public string? AddressLine1 { get; set; }

    public string? AddressLine2 { get; set; }

    public string? LocalityText { get; set; }

    public string? AdministrativeAreaText { get; set; }

    public string? PostalCode { get; set; }

    public string? AddressReference { get; set; }

    public decimal? Latitude { get; set; }

    public decimal? Longitude { get; set; }

    public decimal? ElevationMeters { get; set; }

    public byte? PointPrecisionId { get; set; }

    public byte? PointSourceId { get; set; }

    /// <summary>Su fuente en <c>mdm_geo.SourceLicenses</c>: solo en un punto geocodificado.</summary>
    public string? PointSourceCode { get; set; }

    public DateTimeOffset? PointCapturedAt { get; set; }

    public List<LocationIdentifierRecord> Identifiers { get; set; } = [];
}

/// <summary>Fila de <c>mdm.LocationIdentifiers</c>.</summary>
public sealed class LocationIdentifierRecord : ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public Guid LocationId { get; set; }

    public string Scheme { get; set; } = string.Empty;

    public string Value { get; set; } = string.Empty;

    public Guid? ExternalSystemId { get; set; }

    public DateOnly ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }
}

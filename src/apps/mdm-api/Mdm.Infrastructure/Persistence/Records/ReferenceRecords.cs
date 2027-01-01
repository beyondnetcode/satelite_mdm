namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>
/// Dato de la plataforma (D-069): el mismo para todos los tenants. No lleva <c>TenantId</c> ni filtro por tenant; lo
/// protege la autorización, que solo deja escribir al tenant interno.
/// </summary>
public interface IPlatformRecord;

/// <summary>Fila de <c>mdm_regional.Currencies</c>: una moneda de ISO 4217.</summary>
public sealed class CurrencyRecord : AuditedRecord, IPlatformRecord
{
    public Guid Id { get; set; }

    public string Code { get; set; } = string.Empty;

    public string NumericCode { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public byte MinorUnits { get; set; }

    public bool IsActive { get; set; }

    public long Version { get; set; }
}

/// <summary>
/// Fila de <c>mdm_geo.Countries</c>: identidad ISO 3166-1 del país. <c>Id</c> es también el de su lugar en
/// <c>GeoPlaces</c> (MD-MDM-003 §5.2).
/// </summary>
public sealed class CountryRecord : AuditedRecord, IPlatformRecord
{
    public Guid Id { get; set; }

    public string Alpha2 { get; set; } = string.Empty;

    public string Alpha3 { get; set; } = string.Empty;

    public string NumericCode { get; set; } = string.Empty;

    public string OfficialName { get; set; } = string.Empty;

    public string? EnglishName { get; set; }

    public byte StatusId { get; set; }

    public DateOnly? ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public long Version { get; set; }
}

/// <summary>Fila de <c>mdm_regional.CountrySettings</c>: configuración regional sugerida para un país, por su código ISO. No apunta a <c>mdm_geo</c> (D-070).</summary>
public sealed class CountrySettingsRecord : AuditedRecord, IPlatformRecord
{
    public string CountryCode { get; set; } = string.Empty;

    public string FormatLocale { get; set; } = string.Empty;

    public byte MeasurementSystemId { get; set; }

    /// <summary>ISO 8601: 1 lunes, 6 sábado, 7 domingo.</summary>
    public byte WeekStart { get; set; }

    public byte ClockCycleId { get; set; }

    public long Version { get; set; }

    public List<CountrySettingsCurrencyRecord> Currencies { get; set; } = [];

    public List<CountrySettingsTimeZoneRecord> TimeZones { get; set; } = [];
}

/// <summary>Fila de una lista corta y ordenada: un valor y su lugar.</summary>
internal interface IOrderedValueRecord
{
    string Value { get; }

    byte Position { get; set; }
}

/// <summary>Fila de <c>mdm_regional.CountrySettingsCurrencies</c>: una moneda en uso en el país; la de posición 0 es la principal.</summary>
public sealed class CountrySettingsCurrencyRecord : IPlatformRecord, IOrderedValueRecord
{
    public string CountryCode { get; set; } = string.Empty;

    public string CurrencyCode { get; set; } = string.Empty;

    public byte Position { get; set; }

    string IOrderedValueRecord.Value => CurrencyCode;
}

/// <summary>Fila de <c>mdm_regional.CountrySettingsTimeZones</c>: una zona IANA del país; la de posición 0 es la que se propone.</summary>
public sealed class CountrySettingsTimeZoneRecord : IPlatformRecord, IOrderedValueRecord
{
    public string CountryCode { get; set; } = string.Empty;

    public string TimeZone { get; set; } = string.Empty;

    public byte Position { get; set; }

    string IOrderedValueRecord.Value => TimeZone;
}

/// <summary>
/// Fila de <c>mdm.UnitsOfMeasure</c> (SC-02 de API-MDM-004). La auditoría es nula en la carga inicial: el contrato pide no
/// inventarla.
/// </summary>
public sealed class UnitOfMeasureRecord : IPlatformRecord
{
    public Guid Id { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public bool IsActive { get; set; }

    public string? UnEce20Code { get; set; }

    /// <summary>Su código en el catálogo tributario de cada país que lo tiene.</summary>
    public ICollection<UnitOfMeasureTaxCodeRecord> TaxCodes { get; } = [];

    public byte? DimensionId { get; set; }

    public byte? MeasurementSystemId { get; set; }

    /// <summary>Unidad de referencia de la magnitud, por su código UN/ECE Rec. 20.</summary>
    public string? ReferenceUnEce20Code { get; set; }

    /// <summary>Cuánto vale una unidad en la de referencia. Decimal exacto, nunca binario.</summary>
    public decimal? Factor { get; set; }

    public long Version { get; set; }

    public DateTimeOffset? CreatedAt { get; set; }

    public string? CreatedBy { get; set; }

    public DateTimeOffset? UpdatedAt { get; set; }

    public string? UpdatedBy { get; set; }
}

/// <summary>Fila de <c>mdm.UnitOfMeasureTaxCodes</c>: el código de la unidad en el catálogo tributario de un país, uno por país (G-730).</summary>
public sealed class UnitOfMeasureTaxCodeRecord : IPlatformRecord
{
    public Guid UnitId { get; set; }

    public string CountryCode { get; set; } = string.Empty;

    public string Code { get; set; } = string.Empty;
}

/// <summary>
/// Fila de <c>mdm.ServiceCategories</c>, igual para todos los tenants (D-110). La auditoría es nula en la carga inicial, como en las unidades:
/// el contrato pide no inventarla.
/// </summary>
public sealed class ServiceCategoryRecord : IPlatformRecord
{
    public Guid Id { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public bool IsActive { get; set; }

    public long Version { get; set; }

    public DateTimeOffset? CreatedAt { get; set; }

    public string? CreatedBy { get; set; }

    public DateTimeOffset? UpdatedAt { get; set; }

    public string? UpdatedBy { get; set; }
}

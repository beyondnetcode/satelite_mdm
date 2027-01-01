namespace Mdm.Application.Reference.DTOs;

using Mdm.Application.Geography.DTOs;

/// <summary>Moneda de ISO 4217 (RS-04 de API-MDM-006).</summary>
public sealed record CurrencyDto(string Code, string NumericCode, string Name, int MinorUnits, bool IsActive, long Version);

/// <summary>País en la lista (CO-01).</summary>
public sealed record CountrySummaryDto(
    Guid Id,
    string Alpha2,
    string Alpha3,
    string NumericCode,
    string OfficialName,
    string? EnglishName,
    string Status,
    long Version)
{
    /// <summary>Niveles de su escalera territorial; 0 si no la tiene declarada.</summary>
    public int LevelCount { get; init; }
}

/// <summary>Quién y cuándo, como lo guarda la fila.</summary>
public sealed record AuditDto(DateTimeOffset? CreatedAt, string? CreatedBy, DateTimeOffset? UpdatedAt, string? UpdatedBy);

/// <summary>Configuración regional sugerida de un país (RS-01, RS-02); los literales son los del contrato.</summary>
public sealed record CountrySettingsDto(
    string CountryCode,
    IReadOnlyList<string> CurrencyCodes,
    IReadOnlyList<string> TimeZones,
    string FormatLocale,
    string MeasurementSystem,
    int WeekStart,
    string ClockCycle,
    long Version,
    AuditDto Audit);

/// <summary>Ficha del país (CO-03): un lugar. Su configuración regional es otro dato, en API-MDM-006 (D-070).</summary>
public sealed record CountryDto(CountrySummaryDto Summary, DateOnly? ValidFrom, DateOnly? ValidTo, AuditDto Audit)
{
    public IReadOnlyList<OfficialCodeDto> Codes { get; init; } = [];

    /// <summary>Resumen de su escalera territorial; nulo si no la tiene declarada.</summary>
    public CountrySchemaDto? Schema { get; init; }
}

/// <summary>Resumen de la escalera territorial de un país; entera, en CO-05.</summary>
public sealed record CountrySchemaDto(bool UsesPostalCode, long Version);

/// <summary>Código de un elemento en el catálogo tributario de un país.</summary>
public sealed record CountryTaxCodeDto(string CountryCode, string Code);

/// <summary>
/// Unidad de medida (SC-02 de API-MDM-004). <c>Factor</c> es cuánto vale una unidad en la de referencia de su magnitud;
/// va junto con <c>ReferenceUnEce20Code</c> o no va.
/// </summary>
public sealed record UnitOfMeasureDto(
    string Code,
    string Name,
    string? Description,
    bool IsActive,
    long Version,
    string? UnEce20Code,
    IReadOnlyList<CountryTaxCodeDto> TaxCodes,
    string? Dimension,
    string? MeasurementSystem,
    string? ReferenceUnEce20Code,
    decimal? Factor,
    AuditDto Audit);

/// <summary>Una categoría de servicio (SC-01 y SC-06 de API-MDM-004).</summary>
public sealed record ServiceCategoryDto(string Code, string Name, string? Description, bool IsActive, long Version, AuditDto Audit);

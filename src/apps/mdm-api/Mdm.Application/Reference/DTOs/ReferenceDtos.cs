namespace Mdm.Application.Reference.DTOs;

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
    long Version);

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
public sealed record CountryDto(CountrySummaryDto Summary, DateOnly? ValidFrom, DateOnly? ValidTo, AuditDto Audit);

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
    string? SunatCode,
    string? Dimension,
    string? MeasurementSystem,
    string? ReferenceUnEce20Code,
    decimal? Factor,
    AuditDto Audit);

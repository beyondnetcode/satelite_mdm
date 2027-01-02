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

/// <summary>
/// Lo común de un código tributario (SC-03 y SC-04 de API-MDM-004). <c>Seeded</c>: viene de la carga inicial, y eso no cambia; por eso tampoco dice
/// cuándo se activó. Si alguien lo contrastó con la fuente oficial lo dice <c>VerifiedAt</c> (G-807).
/// </summary>
public abstract record TaxCatalogDto(string Code, string Name, string CountryCode, string OfficialCode, bool IsActive, long Version)
{
    public string? Description { get; init; }

    public bool Seeded { get; init; }

    public DateTimeOffset? FirstActivatedAt { get; init; }

    public string? FirstActivatedBy { get; init; }

    /// <summary>Nulo si nadie lo contrastó, o si su nombre o sus tramos cambiaron después.</summary>
    public DateTimeOffset? VerifiedAt { get; init; }

    public string? VerifiedBy { get; init; }

    public DateTimeOffset? CreatedAt { get; init; }

    public string? CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Un tipo de afectación tributaria (SC-03).</summary>
public sealed record TaxAffectationTypeDto(string Code, string Name, string CountryCode, string OfficialCode, bool IsActive, long Version)
    : TaxCatalogDto(Code, Name, CountryCode, OfficialCode, IsActive, Version);

/// <summary>Un código de detracción (SC-04).</summary>
public sealed record DetractionCodeDto(string Code, string Name, string CountryCode, string OfficialCode, bool IsActive, long Version)
    : TaxCatalogDto(Code, Name, CountryCode, OfficialCode, IsActive, Version)
{
    /// <summary>La que rige hoy; nula si ningún tramo lo cubre.</summary>
    public decimal? RatePercent { get; init; }

    /// <summary>Los tramos, por fecha de inicio.</summary>
    public IReadOnlyList<DetractionRateDto> Rates { get; init; } = [];
}

/// <summary>Un tramo de la tasa de detracción.</summary>
public sealed record DetractionRateDto(decimal RatePercent, DateOnly ValidFrom, DateOnly? ValidTo);

/// <summary>Un perfil de datos adicionales (SC-05): qué datos operativos pide el servicio al liquidarse.</summary>
public sealed record AdditionalDataProfileDto(string Code, string Name, string? Description, bool IsActive, long Version);

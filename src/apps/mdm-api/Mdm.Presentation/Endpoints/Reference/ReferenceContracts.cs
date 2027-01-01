using System.Globalization;
using System.Text.Json.Serialization;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Regional;
using Mdm.Presentation.Endpoints.Geography;

namespace Mdm.Presentation.Endpoints.Reference;

/// <summary>Una lista entera, sin paginar.</summary>
public sealed record ListResponse<T>(IReadOnlyList<T> Items);

/// <summary>Moneda publicada (<c>Currency</c> de API-MDM-006).</summary>
public sealed record CurrencyResponse(string Code, string NumericCode, string Name, int MinorUnits, bool IsActive, long Version)
{
    public static CurrencyResponse From(CurrencyDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        return new CurrencyResponse(dto.Code, dto.NumericCode, dto.Name, dto.MinorUnits, dto.IsActive, dto.Version);
    }
}

/// <summary>País en la lista (<c>CountrySummary</c>). <c>levelCount</c> es 0 si nadie declaró su escalera (CO-05).</summary>
public record CountrySummaryResponse(
    Guid PlaceId,
    string Alpha2,
    string Alpha3,
    string Numeric,
    string OfficialName,
    string? EnglishName,
    string Status,
    int LevelCount,
    long Version)
{
    public static CountrySummaryResponse From(CountrySummaryDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        return new CountrySummaryResponse(
            dto.Id, dto.Alpha2, dto.Alpha3, dto.NumericCode, dto.OfficialName, dto.EnglishName, dto.Status, dto.LevelCount, dto.Version);
    }
}

/// <summary>Resumen de la escalera territorial del país (<c>TerritorialSchemaSummary</c>).</summary>
public sealed record TerritorialSchemaResponse(bool Declared, int LevelCount, bool? UsesPostalCode, long? Version);

/// <summary>Configuración regional publicada (<c>CountrySettings</c> de API-MDM-006).</summary>
public sealed record CountrySettingsResponse(
    string CountryCode,
    IReadOnlyList<string> CurrencyCodes,
    IReadOnlyList<string> TimeZones,
    string FormatLocale,
    string MeasurementSystem,
    int WeekStart,
    string ClockCycle,
    long Version,
    DateTimeOffset? CreatedAt,
    string? CreatedBy,
    DateTimeOffset? UpdatedAt,
    string? UpdatedBy)
{
    public static CountrySettingsResponse From(CountrySettingsDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        return new CountrySettingsResponse(
            dto.CountryCode, dto.CurrencyCodes, dto.TimeZones, dto.FormatLocale, dto.MeasurementSystem, dto.WeekStart, dto.ClockCycle, dto.Version,
            dto.Audit.CreatedAt, dto.Audit.CreatedBy, dto.Audit.UpdatedAt, dto.Audit.UpdatedBy);
    }
}

/// <summary>Ficha del país (<c>Country</c>).</summary>
public sealed record CountryResponse : CountrySummaryResponse
{
    private CountryResponse(CountrySummaryResponse summary)
        : base(summary)
    {
    }

    /// <summary>Se omite si no se conoce: no se inventa desde cuándo existe el país.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    /// <summary>Códigos oficiales con su vigencia y su fuente.</summary>
    public IReadOnlyList<OfficialCodeResponse> Codes { get; init; } = [];

    public required TerritorialSchemaResponse TerritorialSchema { get; init; }

    public DateTimeOffset? CreatedAt { get; init; }

    public string? CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }

    public static CountryResponse From(CountryDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        return new CountryResponse(CountrySummaryResponse.From(dto.Summary))
        {
            ValidFrom = dto.ValidFrom,
            ValidTo = dto.ValidTo,
            Codes = [.. dto.Codes.Select(OfficialCodeResponse.From)],
            TerritorialSchema = new TerritorialSchemaResponse(dto.Schema is not null, dto.Summary.LevelCount, dto.Schema?.UsesPostalCode, dto.Schema?.Version),
            CreatedAt = dto.Audit.CreatedAt,
            CreatedBy = dto.Audit.CreatedBy,
            UpdatedAt = dto.Audit.UpdatedAt,
            UpdatedBy = dto.Audit.UpdatedBy,
        };
    }
}

/// <summary>A cuánto equivale la unidad; el factor viaja como texto decimal, nunca en coma flotante.</summary>
public sealed record UnitConversionResponse(string ReferenceUnEce20Code, string Factor);

/// <summary>Código de la unidad en el catálogo tributario de un país; como mucho uno por país.</summary>
public sealed record CountryTaxCodeResponse(string CountryCode, string Code);

/// <summary>Unidad de medida publicada (<c>UnitOfMeasure</c> de API-MDM-004).</summary>
public sealed record UnitOfMeasureResponse(
    string Code,
    string Name,
    string? Description,
    bool IsActive,
    long Version,
    string? UnEce20Code,
    IReadOnlyList<CountryTaxCodeResponse> TaxCodes,
    string? Dimension,
    string? MeasurementSystem,
    UnitConversionResponse? Conversion,
    DateTimeOffset? CreatedAt,
    string? CreatedBy,
    DateTimeOffset? UpdatedAt,
    string? UpdatedBy)
{
    /// <summary>Hasta los 15 decimales de la columna, sin ceros finales.</summary>
    private const string FactorFormat = "0.###############";

    public static UnitOfMeasureResponse From(UnitOfMeasureDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        var conversion = dto is { ReferenceUnEce20Code: { } reference, Factor: { } factor }
            ? new UnitConversionResponse(reference, factor.ToString(FactorFormat, CultureInfo.InvariantCulture))
            : null;
        return new UnitOfMeasureResponse(
            dto.Code, dto.Name, dto.Description, dto.IsActive, dto.Version, dto.UnEce20Code,
            [.. dto.TaxCodes.Select(t => new CountryTaxCodeResponse(t.CountryCode, t.Code))], dto.Dimension, dto.MeasurementSystem, conversion, dto.Audit.CreatedAt, dto.Audit.CreatedBy, dto.Audit.UpdatedAt, dto.Audit.UpdatedBy);
    }
}

/// <summary>Una categoría de servicio (SC-01 y SC-06).</summary>
public sealed record ServiceCategoryResponse(string Code, string Name, string? Description, bool IsActive, long Version)
{
    public DateTimeOffset? CreatedAt { get; init; }

    public string? CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }

    public static ServiceCategoryResponse From(ServiceCategoryDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        return new ServiceCategoryResponse(dto.Code, dto.Name, dto.Description, dto.IsActive, dto.Version)
        {
            CreatedAt = dto.Audit.CreatedAt,
            CreatedBy = dto.Audit.CreatedBy,
            UpdatedAt = dto.Audit.UpdatedAt,
            UpdatedBy = dto.Audit.UpdatedBy,
        };
    }
}

/// <summary>Resultado de declarar la configuración regional de un país.</summary>
public sealed record DeclaredSettingsResponse(string CountryCode, long Version);

/// <summary>Cuerpo de RS-03. Un campo ausente llega vacío al caso de uso, que lo rechaza.</summary>
public sealed class CountrySettingsRequest
{
    public IReadOnlyList<string>? CurrencyCodes { get; init; }

    public IReadOnlyList<string>? TimeZones { get; init; }

    public string? FormatLocale { get; init; }

    public string? MeasurementSystem { get; init; }

    public int? WeekStart { get; init; }

    public string? ClockCycle { get; init; }

    internal RegionalSettingsInput ToInput() => new(
        CurrencyCodes ?? [],
        TimeZones ?? [],
        FormatLocale ?? string.Empty,
        MeasurementSystem ?? string.Empty,
        WeekStart ?? 0,
        ClockCycle ?? string.Empty);
}

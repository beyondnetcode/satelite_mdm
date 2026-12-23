using System.Globalization;
using System.Text.Json.Serialization;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Regional;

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

/// <summary>
/// País en la lista (<c>CountrySummary</c>). <c>levelCount</c> es 0: la escalera territorial (CO-05, CO-06) aún no se construye.
/// </summary>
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
            dto.Id, dto.Alpha2, dto.Alpha3, dto.NumericCode, dto.OfficialName, dto.EnglishName, dto.Status, 0, dto.Version);
    }
}

/// <summary>Resumen de la escalera territorial del país (<c>TerritorialSchemaSummary</c>).</summary>
public sealed record TerritorialSchemaResponse(bool Declared, int LevelCount, bool? UsesPostalCode, long? Version)
{
    /// <summary>Ningún país la tiene todavía: el contexto de lugares no se ha construido.</summary>
    internal static readonly TerritorialSchemaResponse NotDeclared = new(false, 0, null, null);
}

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

    /// <summary>Códigos oficiales con su vigencia y su fuente: vacío hasta que se construyan los lugares.</summary>
    public IReadOnlyList<object> Codes { get; init; } = [];

    public TerritorialSchemaResponse TerritorialSchema { get; init; } = TerritorialSchemaResponse.NotDeclared;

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
            CreatedAt = dto.Audit.CreatedAt,
            CreatedBy = dto.Audit.CreatedBy,
            UpdatedAt = dto.Audit.UpdatedAt,
            UpdatedBy = dto.Audit.UpdatedBy,
        };
    }
}

/// <summary>A cuánto equivale la unidad; el factor viaja como texto decimal, nunca en coma flotante.</summary>
public sealed record UnitConversionResponse(string ReferenceUnEce20Code, string Factor);

/// <summary>Unidad de medida publicada (<c>UnitOfMeasure</c> de API-MDM-004).</summary>
public sealed record UnitOfMeasureResponse(
    string Code,
    string Name,
    string? Description,
    bool IsActive,
    long Version,
    string? UnEce20Code,
    string? SunatCode,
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
            dto.Code, dto.Name, dto.Description, dto.IsActive, dto.Version, dto.UnEce20Code, dto.SunatCode, dto.Dimension,
            dto.MeasurementSystem, conversion, dto.Audit.CreatedAt, dto.Audit.CreatedBy, dto.Audit.UpdatedAt, dto.Audit.UpdatedBy);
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

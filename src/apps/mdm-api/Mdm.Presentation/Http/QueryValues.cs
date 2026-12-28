using System.Globalization;
using Microsoft.Extensions.Primitives;

namespace Mdm.Presentation.Http;

/// <summary>Valores de la cadena de consulta: nulo si falta o si no se puede leer.</summary>
internal static class QueryValues
{
    public static string? Text(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

    /// <summary>Repetible o separado por comas.</summary>
    public static List<string> List(StringValues raw) =>
        [.. raw.SelectMany(v => (v ?? string.Empty).Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)).Distinct()];

    public static int? Number(string? raw) =>
        int.TryParse(raw, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var value) ? value : null;

    public static DateOnly? Date(string? raw) =>
        DateOnly.TryParseExact(raw, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var value) ? value : null;

    public static decimal? Decimal(string? raw) =>
        decimal.TryParse(raw, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var value) ? value : null;

    public static bool? Flag(string? raw) => bool.TryParse(raw, out var value) ? value : null;

    public static Guid? Id(string? raw) => Guid.TryParse(raw, out var value) ? value : null;
}

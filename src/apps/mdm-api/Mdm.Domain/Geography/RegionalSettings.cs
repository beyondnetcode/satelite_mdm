using System.Text.RegularExpressions;

namespace Mdm.Domain.Geography;

/// <summary>Lo que se declara de un país, en los literales del contrato y sin validar.</summary>
public sealed record RegionalSettingsInput(
    IReadOnlyList<string> CurrencyCodes,
    IReadOnlyList<string> TimeZones,
    string FormatLocale,
    string MeasurementSystem,
    int WeekStart,
    string ClockCycle);

/// <summary>
/// Configuración regional ya comprobada (D-068): monedas ISO 4217 y zonas IANA en orden de preferencia, etiqueta
/// BCP 47, sistema de medidas, primer día de la semana y reloj. Solo se obtiene con <see cref="Create"/>, así que quien
/// la recibe no la vuelve a comprobar. Que la moneda exista en el catálogo lo comprueba la aplicación.
/// </summary>
public sealed partial class RegionalSettings
{
    public const int MaxCurrencies = 10;
    public const int MaxTimeZones = 40;
    public const int TimeZoneMaxLength = 64;
    public const int LocaleMaxLength = 35;

    private const int Monday = 1;
    private const int Saturday = 6;
    private const int Sunday = 7;

    private RegionalSettings(
        (IReadOnlyList<string> Currencies, IReadOnlyList<string> TimeZones) lists,
        string formatLocale,
        (MeasurementSystem Measurement, int WeekStart, ClockCycle Clock) habits)
    {
        CurrencyCodes = lists.Currencies;
        TimeZones = lists.TimeZones;
        FormatLocale = formatLocale;
        MeasurementSystem = habits.Measurement;
        WeekStart = habits.WeekStart;
        ClockCycle = habits.Clock;
    }

    /// <summary>Monedas en uso, sin repetir; la primera es la principal.</summary>
    public IReadOnlyList<string> CurrencyCodes { get; }

    /// <summary>Zonas de la base IANA, sin repetir; la primera es la que se propone.</summary>
    public IReadOnlyList<string> TimeZones { get; }

    public string FormatLocale { get; }

    public MeasurementSystem MeasurementSystem { get; }

    /// <summary>ISO 8601: 1 lunes, 6 sábado, 7 domingo.</summary>
    public int WeekStart { get; }

    public ClockCycle ClockCycle { get; }

    /// <summary>Días con los que puede empezar la semana.</summary>
    public static IReadOnlyList<int> WeekStarts { get; } = [Monday, Saturday, Sunday];

    public static Result<RegionalSettings> Create(RegionalSettingsInput input)
    {
        ArgumentNullException.ThrowIfNull(input);
        var zones = input.TimeZones.Select(CanonicalZone).ToList();
        var measurement = ByName<MeasurementSystem>(input.MeasurementSystem);
        var clock = ByName<ClockCycle>(input.ClockCycle);

        var error = CurrencyError(input.CurrencyCodes) ?? TimeZoneError(zones) ?? HabitError(input, measurement, clock);
        return error is null
            ? Result<RegionalSettings>.Success(new RegionalSettings(
                ([.. input.CurrencyCodes], [.. zones.OfType<string>()]),
                input.FormatLocale,
                (measurement!, input.WeekStart, clock!)))
            : Result<RegionalSettings>.Failure(error);
    }

    private static string? CurrencyError(IReadOnlyList<string> codes)
    {
        if (codes.Count == 0)
        {
            return DomainErrors.Validation.CurrenciesRequired;
        }

        var valid = codes.Count <= MaxCurrencies && AreUnique(codes) && codes.All(c => c is not null && CurrencyCode().IsMatch(c));
        return valid ? null : DomainErrors.Validation.UnknownCurrency;
    }

    private static string? TimeZoneError(IReadOnlyList<string?> zones)
    {
        if (zones.Count == 0)
        {
            return DomainErrors.Validation.TimeZonesRequired;
        }

        var valid = zones.Count <= MaxTimeZones && !zones.Contains(null) && AreUnique(zones);
        return valid ? null : DomainErrors.Validation.UnknownTimeZone;
    }

    private static string? HabitError(RegionalSettingsInput input, MeasurementSystem? measurement, ClockCycle? clock)
    {
        if (input.FormatLocale is not { Length: > 0 and <= LocaleMaxLength } || !LocaleTag().IsMatch(input.FormatLocale))
        {
            return DomainErrors.Validation.UnknownLocale;
        }

        if (measurement is null)
        {
            return DomainErrors.Validation.MeasurementSystemInvalid;
        }

        if (!WeekStarts.Contains(input.WeekStart))
        {
            return DomainErrors.Validation.WeekStartInvalid;
        }

        return clock is null ? DomainErrors.Validation.ClockCycleInvalid : null;
    }

    /// <summary>
    /// La zona tal como la escribe la base IANA, o <c>null</c> si no existe. .NET también acepta los nombres de Windows
    /// («Eastern Standard Time»); esos no son de la base y se rechazan.
    /// </summary>
    private static string? CanonicalZone(string? zone) =>
        zone is { Length: > 0 and <= TimeZoneMaxLength }
        && TimeZoneInfo.TryFindSystemTimeZoneById(zone, out var found)
        && found.HasIanaId
            ? found.Id
            : null;

    private static T? ByName<T>(string? name)
        where T : DomainEnumeration =>
        DomainEnumeration.GetAll<T>().FirstOrDefault(e => string.Equals(e.Name, name, StringComparison.Ordinal));

    private static bool AreUnique(IReadOnlyList<string?> values) => values.Distinct(StringComparer.Ordinal).Count() == values.Count;

    [GeneratedRegex("^[A-Z]{3}\\z", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex CurrencyCode();

    /// <summary>Etiqueta BCP 47 (RFC 5646 §2.1) bien formada: idioma, escritura, región, variantes y extensiones.</summary>
    [GeneratedRegex(
        "^[A-Za-z]{2,3}(-[A-Za-z]{4})?(-([A-Za-z]{2}|[0-9]{3}))?(-([A-Za-z0-9]{5,8}|[0-9][A-Za-z0-9]{3}))*(-[A-WY-Za-wy-z0-9](-[A-Za-z0-9]{2,8})+)*\\z",
        RegexOptions.CultureInvariant,
        matchTimeoutMilliseconds: 100)]
    private static partial Regex LocaleTag();
}

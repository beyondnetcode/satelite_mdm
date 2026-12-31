using System.Text.RegularExpressions;

namespace Mdm.Domain.Regional;

/// <summary>Monedas, zonas horarias, etiqueta de idioma, medidas, primer día de la semana y reloj, en ese orden.</summary>
internal sealed partial class RegionalSettingsValidator(ValueObject<RegionalSettingsInput> subject)
    : AbstractRuleValidator<ValueObject<RegionalSettingsInput>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var input = Subject.GetValue();
        Check(nameof(input.CurrencyCodes), CurrencyError(input.CurrencyCodes));
        Check(nameof(input.TimeZones), TimeZoneError(input.TimeZones));
        Check(nameof(input.FormatLocale), LocaleError(input.FormatLocale));
        Check(nameof(input.MeasurementSystem), RegionalSettings.ByName<MeasurementSystem>(input.MeasurementSystem) is null ? DomainErrors.Validation.MeasurementSystemInvalid : null);
        Check(nameof(input.WeekStart), RegionalSettings.WeekStarts.Contains(input.WeekStart) ? null : DomainErrors.Validation.WeekStartInvalid);
        Check(nameof(input.ClockCycle), RegionalSettings.ByName<ClockCycle>(input.ClockCycle) is null ? DomainErrors.Validation.ClockCycleInvalid : null);
    }

    private static string? CurrencyError(IReadOnlyList<string> codes)
    {
        if (codes.Count == 0)
        {
            return DomainErrors.Validation.CurrenciesRequired;
        }

        var valid = codes.Count <= RegionalSettings.MaxCurrencies && AreUnique(codes) && codes.All(c => c is not null && CurrencyCode().IsMatch(c));
        return valid ? null : DomainErrors.Validation.UnknownCurrency;
    }

    /// <summary>Ya llegan como las escribe la base IANA; la que no existe llega tal cual.</summary>
    private static string? TimeZoneError(IReadOnlyList<string> zones)
    {
        if (zones.Count == 0)
        {
            return DomainErrors.Validation.TimeZonesRequired;
        }

        var valid = zones.Count <= RegionalSettings.MaxTimeZones && AreUnique(zones) && zones.All(z => RegionalSettings.CanonicalZone(z) is not null);
        return valid ? null : DomainErrors.Validation.UnknownTimeZone;
    }

    private static string? LocaleError(string? locale) =>
        locale is { Length: > 0 and <= RegionalSettings.LocaleMaxLength } && LocaleTag().IsMatch(locale) ? null : DomainErrors.Validation.UnknownLocale;

    private static bool AreUnique(IReadOnlyList<string> values) => values.Distinct(StringComparer.Ordinal).Count() == values.Count;

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }

    [GeneratedRegex("^[A-Z]{3}\\z", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex CurrencyCode();

    /// <summary>Etiqueta BCP 47 (RFC 5646 §2.1) bien formada: idioma, escritura, región, variantes y extensiones.</summary>
    [GeneratedRegex(
        "^[A-Za-z]{2,3}(-[A-Za-z]{4})?(-([A-Za-z]{2}|[0-9]{3}))?(-([A-Za-z0-9]{5,8}|[0-9][A-Za-z0-9]{3}))*(-[A-WY-Za-wy-z0-9](-[A-Za-z0-9]{2,8})+)*\\z",
        RegexOptions.CultureInvariant,
        matchTimeoutMilliseconds: 100)]
    private static partial Regex LocaleTag();
}

namespace Mdm.Domain.Regional;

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
public sealed class RegionalSettings : ValueObject<RegionalSettingsInput>
{
    public const int MaxCurrencies = 10;
    public const int MaxTimeZones = 40;
    public const int TimeZoneMaxLength = 64;
    public const int LocaleMaxLength = 35;

    private const int Monday = 1;
    private const int Saturday = 6;
    private const int Sunday = 7;

    private RegionalSettings(RegionalSettingsInput value) : base(value)
    {
        // Nulos solo si el valor no es válido, y ese no sale de Create.
        MeasurementSystem = ByName<MeasurementSystem>(value.MeasurementSystem)!;
        ClockCycle = ByName<ClockCycle>(value.ClockCycle)!;
    }

    /// <summary>Monedas en uso, sin repetir; la primera es la principal.</summary>
    public IReadOnlyList<string> CurrencyCodes => GetValue().CurrencyCodes;

    /// <summary>Zonas de la base IANA, sin repetir; la primera es la que se propone.</summary>
    public IReadOnlyList<string> TimeZones => GetValue().TimeZones;

    public string FormatLocale => GetValue().FormatLocale;

    public MeasurementSystem MeasurementSystem { get; }

    /// <summary>ISO 8601: 1 lunes, 6 sábado, 7 domingo.</summary>
    public int WeekStart => GetValue().WeekStart;

    public ClockCycle ClockCycle { get; }

    /// <summary>Días con los que puede empezar la semana.</summary>
    public static IReadOnlyList<int> WeekStarts { get; } = [Monday, Saturday, Sunday];

    public static Result<RegionalSettings> Create(RegionalSettingsInput input)
    {
        ArgumentNullException.ThrowIfNull(input);
        var settings = new RegionalSettings(input with
        {
            CurrencyCodes = [.. input.CurrencyCodes],
            TimeZones = [.. input.TimeZones.Select(z => CanonicalZone(z) ?? z)],
        });
        return settings.FirstErrorCode() is { } error ? Result<RegionalSettings>.Failure(error) : Result<RegionalSettings>.Success(settings);
    }

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new RegionalSettingsValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        var value = GetValue();
        return [string.Join(',', value.CurrencyCodes), string.Join(',', value.TimeZones), value.FormatLocale, value.MeasurementSystem, value.WeekStart, value.ClockCycle];
    }

    /// <summary>
    /// La zona tal como la escribe la base IANA, o <c>null</c> si no existe. .NET también acepta los nombres de Windows
    /// («Eastern Standard Time»); esos no son de la base y se rechazan.
    /// </summary>
    internal static string? CanonicalZone(string? zone) =>
        zone is { Length: > 0 and <= TimeZoneMaxLength }
        && TimeZoneInfo.TryFindSystemTimeZoneById(zone, out var found)
        && found.HasIanaId
            ? found.Id
            : null;

    internal static T? ByName<T>(string? name)
        where T : DomainEnumeration =>
        DomainEnumeration.GetAll<T>().FirstOrDefault(e => string.Equals(e.Name, name, StringComparison.Ordinal));
}

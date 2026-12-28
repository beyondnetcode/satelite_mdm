using Mdm.Domain.Regional.Events;

namespace Mdm.Domain.Regional;

/// <summary>
/// Raíz del agregado «configuración regional de un país» (D-068, D-070): los valores que se sugieren a quien opera en él —
/// monedas, zonas horarias, formato y medidas—. No es un lugar: con Geografía solo comparte el código ISO del país.
///
/// <para><b>Dato de la plataforma.</b> Hay una por país para toda la suite, no una por tenant (D-069).</para>
/// </summary>
public sealed class CountrySettings : AggregateRoot<CountrySettings, CountrySettingsProps>
{
    private CountrySettings(CountrySettingsProps props, long version) : base(props)
    {
        // La identidad es el código del país; el Id de la shell solo admite un Guid y aquí no se usa.
        Version = version;
        PersistedVersion = version;
    }

    /// <summary>Versión del agregado (token de concurrencia y ETag). Oculta a la de la shell, que es <c>int</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó (0 si es nuevo): el valor esperado del <c>UPDATE</c>.</summary>
    public long PersistedVersion { get; }

    public CountryCode CountryCode => Props.CountryCode;

    public RegionalSettings Settings => Props.Settings;

    public AuditValueObject Audit => Props.Audit;

    /// <summary>Primera declaración de un país que no la tenía. Nace con versión 1.</summary>
    public static Result<CountrySettings> Declare(CountryCode countryCode, RegionalSettings settings, ActorId createdBy)
    {
        ArgumentNullException.ThrowIfNull(countryCode);
        ArgumentNullException.ThrowIfNull(settings);
        var region = new CountrySettings(CountrySettingsProps.New(countryCode, settings, createdBy), version: 0);
        region.BrokenRules.AddBrokenRulesOf(countryCode);
        region.BrokenRules.AddBrokenRulesOf(createdBy);
        if (!region.IsValid())
        {
            return Result<CountrySettings>.Failure(region.BrokenRules.FirstErrorCode());
        }

        region.Version = 1;
        region.DomainEvents.RaiseEvent(new CountrySettingsChangedEvent(countryCode.GetValue(), region.Version));
        return Result<CountrySettings>.Success(region);
    }

    /// <summary>
    /// Reconstruye el agregado desde su foto, sin emitir eventos. Unos valores que ya no son válidos (p. ej. una zona que
    /// la base IANA retiró) son un problema de datos: se falla en vez de servir una configuración a medias.
    /// </summary>
    public static CountrySettings Load(CountrySettingsSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        var settings = RegionalSettings.Create(snapshot.Settings);
        return settings.IsSuccess
            ? new CountrySettings(CountrySettingsProps.From(snapshot, settings.Value), snapshot.Version)
            : throw new InvalidOperationException($"Configuración regional persistida inválida ({settings.Error}).");
    }

    /// <summary>Reemplaza la configuración completa.</summary>
    public Result Change(RegionalSettings settings, ActorId updatedBy)
    {
        ArgumentNullException.ThrowIfNull(settings);
        BrokenRules.Clear();
        BrokenRules.AddBrokenRulesOf(updatedBy);
        if (BrokenRules.GetBrokenRules().Count > 0)
        {
            return Result.Failure(BrokenRules.FirstErrorCode());
        }

        SetProps(Props.WithSettings(settings));
        Version++;
        Props.Audit.Update(updatedBy.GetValue());
        TrackingState.MarkAsDirty();
        DomainEvents.RaiseEvent(new CountrySettingsChangedEvent(CountryCode.GetValue(), Version));
        return Result.Success();
    }
}

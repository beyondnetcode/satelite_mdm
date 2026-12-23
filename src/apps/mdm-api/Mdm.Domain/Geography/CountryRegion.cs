using Mdm.Domain.Geography.Events;

namespace Mdm.Domain.Geography;

/// <summary>
/// Raíz del agregado «configuración regional de un país» (D-068): monedas, zonas horarias, formato y medidas. Tiene su
/// propia versión, aparte de la del país: cambiarla no toca su nombre ni sus códigos.
///
/// <para><b>Dato de la plataforma.</b> Hay una por país para toda la suite, no una por tenant (D-069).</para>
/// </summary>
public sealed class CountryRegion : AggregateRoot<CountryRegion, CountryRegionProps>
{
    private CountryRegion(CountryRegionProps props, long version) : base(props)
    {
        SetId(props.CountryId.GetValue().ToString());
        Version = version;
        PersistedVersion = version;
    }

    /// <summary>Versión del agregado (token de concurrencia y ETag). Oculta a la de la shell, que es <c>int</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó (0 si es nuevo): el valor esperado del <c>UPDATE</c>.</summary>
    public long PersistedVersion { get; }

    public CountryId CountryId => Props.CountryId;

    public RegionalSettings Settings => Props.Settings;

    public AuditValueObject Audit => Props.Audit;

    /// <summary>Primera declaración de un país que no la tenía. Nace con versión 1.</summary>
    public static Result<CountryRegion> Declare(CountryId countryId, RegionalSettings settings, ActorId createdBy)
    {
        ArgumentNullException.ThrowIfNull(countryId);
        ArgumentNullException.ThrowIfNull(settings);
        var region = new CountryRegion(CountryRegionProps.New(countryId, settings, createdBy), version: 0);
        region.BrokenRules.AddBrokenRulesOf(countryId);
        region.BrokenRules.AddBrokenRulesOf(createdBy);
        if (!region.IsValid())
        {
            return Result<CountryRegion>.Failure(region.BrokenRules.FirstErrorCode());
        }

        region.Version = 1;
        region.DomainEvents.RaiseEvent(new CountryRegionChangedEvent(countryId.GetValue(), region.Version));
        return Result<CountryRegion>.Success(region);
    }

    /// <summary>
    /// Reconstruye el agregado desde su foto, sin emitir eventos. Unos valores que ya no son válidos (p. ej. una zona que
    /// la base IANA retiró) son un problema de datos: se falla en vez de servir una configuración a medias.
    /// </summary>
    public static CountryRegion Load(CountryRegionSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        var settings = RegionalSettings.Create(snapshot.Settings);
        return settings.IsSuccess
            ? new CountryRegion(CountryRegionProps.From(snapshot, settings.Value), snapshot.Version)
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
        DomainEvents.RaiseEvent(new CountryRegionChangedEvent(CountryId.GetValue(), Version));
        return Result.Success();
    }
}

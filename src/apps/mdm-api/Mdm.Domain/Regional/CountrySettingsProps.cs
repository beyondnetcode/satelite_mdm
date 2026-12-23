namespace Mdm.Domain.Regional;

/// <summary>Estado de la configuración regional de un país. Inmutable desde fuera: cada cambio produce una copia.</summary>
public sealed class CountrySettingsProps : IProps
{
    private CountrySettingsProps(CountryCode countryCode, RegionalSettings settings, AuditValueObject audit)
    {
        CountryCode = countryCode;
        Settings = settings;
        Audit = audit;
    }

    public CountryCode CountryCode { get; }

    public RegionalSettings Settings { get; private set; }

    public AuditValueObject Audit { get; }

    internal static CountrySettingsProps New(CountryCode countryCode, RegionalSettings settings, ActorId createdBy) =>
        new(countryCode, settings, AuditValueObject.Create(createdBy.GetValue()));

    internal static CountrySettingsProps From(CountrySettingsSnapshot snapshot, RegionalSettings settings) =>
        new(
            CountryCode.Find(snapshot.CountryCode) ?? throw new InvalidOperationException("Configuración regional persistida de un país que no existe."),
            settings, AuditValueObject.Load(snapshot.Audit));

    internal CountrySettingsProps WithSettings(RegionalSettings settings)
    {
        var clone = (CountrySettingsProps)MemberwiseClone();
        clone.Settings = settings;
        return clone;
    }

    public object Clone() => MemberwiseClone();
}

/// <summary>Foto persistida, en tipos primitivos, con la que <see cref="CountrySettings.Load"/> reconstruye el agregado.</summary>
public sealed record CountrySettingsSnapshot(string CountryCode, RegionalSettingsInput Settings, AuditProps Audit, long Version);

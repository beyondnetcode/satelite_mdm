namespace Mdm.Domain.Geography;

/// <summary>Estado de la configuración regional de un país. Inmutable desde fuera: cada cambio produce una copia.</summary>
public sealed class CountryRegionProps : IProps
{
    private CountryRegionProps(CountryId countryId, RegionalSettings settings, AuditValueObject audit)
    {
        CountryId = countryId;
        Settings = settings;
        Audit = audit;
    }

    public CountryId CountryId { get; }

    public RegionalSettings Settings { get; private set; }

    public AuditValueObject Audit { get; }

    internal static CountryRegionProps New(CountryId countryId, RegionalSettings settings, ActorId createdBy) =>
        new(countryId, settings, AuditValueObject.Create(createdBy.GetValue()));

    internal static CountryRegionProps From(CountryRegionSnapshot snapshot, RegionalSettings settings) =>
        new(CountryId.Load(snapshot.CountryId), settings, AuditValueObject.Load(snapshot.Audit));

    internal CountryRegionProps WithSettings(RegionalSettings settings)
    {
        var clone = (CountryRegionProps)MemberwiseClone();
        clone.Settings = settings;
        return clone;
    }

    public object Clone() => MemberwiseClone();
}

/// <summary>Foto persistida, en tipos primitivos, con la que <see cref="CountryRegion.Load"/> reconstruye el agregado.</summary>
public sealed record CountryRegionSnapshot(Guid CountryId, RegionalSettingsInput Settings, AuditProps Audit, long Version);

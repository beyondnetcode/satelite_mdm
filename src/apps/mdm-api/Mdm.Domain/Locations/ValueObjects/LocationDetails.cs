namespace Mdm.Domain.Locations;

/// <summary>Datos de una ubicación con forma válida. Si su tipo, su país y su lugar existen lo comprueba el agregado con los catálogos.</summary>
public sealed class LocationDetails : ValueObject<LocationData>
{
    private LocationDetails(LocationData value) : base(value)
    {
    }

    public static LocationDetails Create(LocationData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new LocationDataValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

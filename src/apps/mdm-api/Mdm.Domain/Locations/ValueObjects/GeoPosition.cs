namespace Mdm.Domain.Locations;

/// <summary>Punto comprobado: está en la Tierra y dice su fuente solo si es geocodificado.</summary>
public sealed class GeoPosition : ValueObject<GeoPoint>
{
    private GeoPosition(GeoPoint value) : base(value)
    {
    }

    public static GeoPosition Create(GeoPoint value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new GeoPointValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

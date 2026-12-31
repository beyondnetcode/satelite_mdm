namespace Mdm.Domain.Locations;

/// <summary>Identificador de una ubicación con forma válida en su esquema.</summary>
public sealed class LocationIdentifierCode : ValueObject<LocationIdentifierKey>
{
    private LocationIdentifierCode(LocationIdentifierKey value) : base(value)
    {
    }

    public static LocationIdentifierCode Create(LocationIdentifierKey value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new LocationIdentifierKeyValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

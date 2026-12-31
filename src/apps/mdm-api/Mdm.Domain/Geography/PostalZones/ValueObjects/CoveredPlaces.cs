namespace Mdm.Domain.Geography.PostalZones;

/// <summary>Los lugares que cubre una zona: hasta 500 y ninguno repetido.</summary>
public sealed class CoveredPlaces : ValueObject<IReadOnlyList<Guid>>
{
    private CoveredPlaces(IReadOnlyList<Guid> value) : base(value)
    {
    }

    public static CoveredPlaces Create(IReadOnlyList<Guid> value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new CoveredPlacesValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        return GetValue().Cast<object>();
    }
}

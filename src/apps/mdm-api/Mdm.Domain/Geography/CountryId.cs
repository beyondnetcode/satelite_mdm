namespace Mdm.Domain.Geography;

/// <summary>Identidad de un país en MDM: la misma que tendrá su lugar (<c>GeoPlaces.Id</c> de MD-MDM-003).</summary>
public sealed class CountryId : IdValueObject
{
    private CountryId(Guid value) : base(value)
    {
    }

    public static new CountryId Load(Guid value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new NonEmptyIdValidator(this, nameof(CountryId)));
    }
}

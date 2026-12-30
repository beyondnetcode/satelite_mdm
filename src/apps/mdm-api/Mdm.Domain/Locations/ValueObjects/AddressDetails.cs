namespace Mdm.Domain.Locations;

/// <summary>Dirección con forma válida, la de una ubicación o la propia de una sede. Si su país y su lugar existen lo dice <see cref="AddressRules"/>.</summary>
public sealed class AddressDetails : ValueObject<PostalAddress>
{
    private AddressDetails(PostalAddress value) : base(value)
    {
    }

    public static AddressDetails Create(PostalAddress value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new PostalAddressValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

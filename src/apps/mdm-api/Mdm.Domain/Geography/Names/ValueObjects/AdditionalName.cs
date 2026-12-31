namespace Mdm.Domain.Geography.Names;

/// <summary>Un nombre que una persona añade a un lugar. El oficial no: se corrige.</summary>
public sealed class AdditionalName : ValueObject<PlaceNameEntry>
{
    private AdditionalName(PlaceNameEntry value) : base(value)
    {
    }

    public static AdditionalName Create(PlaceNameEntry value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new AdditionalNameValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

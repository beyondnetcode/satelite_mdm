namespace Mdm.Domain.Parties;

/// <summary>Lo editable de un lugar de llenado, con forma válida.</summary>
public sealed class FillingSiteDetails : ValueObject<FillingSiteData>
{
    private FillingSiteDetails(FillingSiteData value) : base(value)
    {
    }

    public static FillingSiteDetails Create(FillingSiteData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new FillingSiteDataValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

namespace Mdm.Domain.Services;

/// <summary>Tratamiento tributario que se añade, con forma válida. Si el país y los códigos valen lo dicen los catálogos.</summary>
public sealed class TaxTreatmentTerms : ValueObject<TreatmentData>
{
    private TaxTreatmentTerms(TreatmentData value) : base(value)
    {
    }

    public static TaxTreatmentTerms Create(TreatmentData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TreatmentDataValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

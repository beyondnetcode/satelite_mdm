namespace Mdm.Domain.ExternalSystems;

/// <summary>Datos de un sistema externo con forma válida.</summary>
public sealed class ExternalSystemDetails : ValueObject<ExternalSystemData>
{
    private ExternalSystemDetails(ExternalSystemData value) : base(value)
    {
    }

    public static ExternalSystemDetails Create(ExternalSystemData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new ExternalSystemDataValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

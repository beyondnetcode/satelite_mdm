using Mdm.Domain.Kernel.Validators;

namespace Mdm.Domain.Kernel.ValueObjects;

/// <summary>Vigencia que no termina antes de empezar.</summary>
public sealed class ValidityPeriod : ValueObject<Validity>
{
    private ValidityPeriod(Validity value) : base(value)
    {
    }

    public static ValidityPeriod Create(Validity value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new ValidityValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

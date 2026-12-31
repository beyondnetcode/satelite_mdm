namespace Mdm.Domain.Geography.Successions;

/// <summary>Aprobación o rechazo de una sucesión, con quien decide y su motivo.</summary>
public sealed class SuccessionVerdict : ValueObject<SuccessionDecision>
{
    private SuccessionVerdict(SuccessionDecision value) : base(value)
    {
    }

    public static SuccessionVerdict Create(SuccessionDecision value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new SuccessionVerdictValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

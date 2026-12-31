namespace Mdm.Domain.Geography.Successions;

/// <summary>La norma que manda el cambio.</summary>
public sealed class LegalAct : StringValueObject
{
    public const int MaxLength = 300;

    private static readonly TextRule Rule = new(nameof(LegalAct), MaxLength, SuccessionErrors.LegalActInvalid, SuccessionErrors.LegalActInvalid);

    private LegalAct(string value) : base(value)
    {
    }

    public static LegalAct Create(string? value) => new(value ?? string.Empty);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TextRuleValidator(this, Rule));
    }
}

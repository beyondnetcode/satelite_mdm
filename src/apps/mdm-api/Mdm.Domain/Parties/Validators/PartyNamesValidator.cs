namespace Mdm.Domain.Parties;

/// <summary>La razón social es obligatoria; las dos tienen longitud máxima.</summary>
internal sealed class PartyNamesValidator(ValueObject<PartyNames> subject) : AbstractRuleValidator<ValueObject<PartyNames>>(subject)
{
    private static readonly TextRule LegalNameRule = new(
        "LegalName", PartyNames.MaxLength, PartyErrors.Validation.LegalNameRequired, PartyErrors.Validation.LegalNameTooLong);

    public override void AddRules(RuleContext? context)
    {
        var (legalName, tradeName) = Subject.GetValue();
        if (LegalNameRule.Check(legalName) is { } error)
        {
            AddBrokenRule(nameof(PartyNames.LegalName), error);
        }

        if (tradeName?.Length > PartyNames.MaxLength)
        {
            AddBrokenRule(nameof(PartyNames.TradeName), PartyErrors.Validation.TradeNameTooLong);
        }
    }
}

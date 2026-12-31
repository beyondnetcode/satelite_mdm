namespace Mdm.Domain.Parties;

/// <summary>País, esquema y valor informados y con su longitud.</summary>
internal sealed class IdentifierKeyValidator(ValueObject<IdentifierKey> subject) : AbstractRuleValidator<ValueObject<IdentifierKey>>(subject)
{
    private static readonly TextRule SchemeCodeRule = new(
        "SchemeCode", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.SchemeCodeRequired, PartyErrors.Validation.SchemeCodeTooLong);

    private static readonly TextRule IdentifierValueRule = new(
        "Value", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.IdentifierValueRequired, PartyErrors.Validation.IdentifierValueTooLong);

    public override void AddRules(RuleContext? context)
    {
        var (country, scheme, value) = Subject.GetValue();
        var error = CountryForm.Check(country)
            ?? SchemeCodeRule.Check(scheme)
            ?? IdentifierValueRule.Check(value);
        if (error is not null)
        {
            AddBrokenRule(nameof(IdentifierKey), error);
        }
    }
}

namespace Mdm.Domain.Regional;

/// <summary>Tres dígitos.</summary>
internal sealed class CurrencyNumericCodeValidator(ValueObject<string> subject) : AbstractRuleValidator<ValueObject<string>>(subject)
{
    private const int Length = 3;

    public override void AddRules(RuleContext? context)
    {
        var value = Subject.GetValue();
        if (value.Length != Length || !value.All(char.IsAsciiDigit))
        {
            AddBrokenRule(nameof(CurrencyNumericCode), CurrencyErrors.Validation.NumericCodeInvalid);
        }
    }
}

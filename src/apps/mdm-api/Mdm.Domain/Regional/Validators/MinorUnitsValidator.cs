namespace Mdm.Domain.Regional;

/// <summary>De cero a cuatro.</summary>
internal sealed class MinorUnitsValidator(ValueObject<int> subject) : AbstractRuleValidator<ValueObject<int>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (Subject.GetValue() is < 0 or > MinorUnits.Max)
        {
            AddBrokenRule(nameof(MinorUnits), CurrencyErrors.Validation.MinorUnitsInvalid);
        }
    }
}

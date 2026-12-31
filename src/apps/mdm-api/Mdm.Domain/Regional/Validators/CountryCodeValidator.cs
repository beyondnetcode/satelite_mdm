namespace Mdm.Domain.Regional;

/// <summary>ISO 3166-1 asigna ese código.</summary>
internal sealed class CountryCodeValidator(ValueObject<string> subject) : AbstractRuleValidator<ValueObject<string>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (!CountryCode.IsAssigned(Subject.GetValue()))
        {
            AddBrokenRule(nameof(CountryCode), DomainErrors.Regional.CountryUnknown);
        }
    }
}

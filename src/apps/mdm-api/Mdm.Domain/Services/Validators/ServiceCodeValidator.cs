namespace Mdm.Domain.Services;

/// <summary>De 2 a 20 mayúsculas, dígitos o guiones, sin empezar por guion. Que falte es otro error: 400 y no 422.</summary>
internal sealed class ServiceCodeValidator(ValueObject<string> subject) : AbstractRuleValidator<ValueObject<string>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var code = Subject.GetValue();
        if (code.Length == 0)
        {
            AddBrokenRule(nameof(ServiceCode), DomainErrors.Validation.CodeRequired);
        }
        else if (code.Length is < 2 or > ServiceCode.MaxLength || code[0] == '-' || !code.All(c => char.IsAsciiLetterUpper(c) || char.IsAsciiDigit(c) || c == '-'))
        {
            AddBrokenRule(nameof(ServiceCode), ServiceErrors.CodeInvalid);
        }
    }
}

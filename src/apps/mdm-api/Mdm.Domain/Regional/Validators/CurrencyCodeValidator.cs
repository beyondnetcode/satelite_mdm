namespace Mdm.Domain.Regional;

/// <summary>Tres letras mayúsculas. Que ISO 4217 lo asigne lo responde quien lo registra: aquí no hay copia de la norma.</summary>
internal sealed class CurrencyCodeValidator(ValueObject<string> subject) : AbstractRuleValidator<ValueObject<string>>(subject)
{
    private const int Length = 3;

    public override void AddRules(RuleContext? context)
    {
        var value = Subject.GetValue();
        if (value.Length != Length || !value.All(char.IsAsciiLetterUpper))
        {
            AddBrokenRule(nameof(CurrencyCode), CurrencyErrors.Validation.CodeInvalid);
        }
    }
}

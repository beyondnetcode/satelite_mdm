namespace Mdm.Domain.ExternalSystems;

/// <summary>Una letra y después letras, dígitos o guion bajo; de dos a cincuenta caracteres.</summary>
internal sealed class SystemCodeValidator(ValueObject<string> subject) : AbstractRuleValidator<ValueObject<string>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (!ExternalSystemCodes.IsSystem(Subject.GetValue()))
        {
            AddBrokenRule(nameof(SystemCode), ExternalSystemErrors.CodeInvalid);
        }
    }
}

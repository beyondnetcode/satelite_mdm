using System.Text.RegularExpressions;

namespace Mdm.Domain.BusinessUnits;

/// <summary>Una letra y después letras, dígitos o guion bajo; de dos a cincuenta caracteres.</summary>
internal sealed partial class BusinessUnitCodeValidator(ValueObject<string> subject) : AbstractRuleValidator<ValueObject<string>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (!Pattern().IsMatch(Subject.GetValue()))
        {
            AddBrokenRule(nameof(BusinessUnitCode), BusinessUnitErrors.CodeInvalid);
        }
    }

    [GeneratedRegex(@"\A[A-Z][A-Z0-9_]{1,49}\z", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Pattern();
}

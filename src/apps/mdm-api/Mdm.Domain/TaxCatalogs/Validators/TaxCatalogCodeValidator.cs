using System.Text.RegularExpressions;

namespace Mdm.Domain.TaxCatalogs;

/// <summary>Dos letras de país, un guion y hasta 47 letras, dígitos o guiones. La regla rota no sale del dominio: la raíz responde con la de su catálogo.</summary>
internal sealed partial class TaxCatalogCodeValidator(ValueObject<string> subject) : AbstractRuleValidator<ValueObject<string>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (!Pattern().IsMatch(Subject.GetValue()))
        {
            AddBrokenRule(nameof(TaxCatalogCode), "code_invalid");
        }
    }

    [GeneratedRegex(@"\A[A-Z]{2}-[A-Z0-9][A-Z0-9-]{0,46}\z", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Pattern();
}

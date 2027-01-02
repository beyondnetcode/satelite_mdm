using System.Text.RegularExpressions;

namespace Mdm.Domain.TaxCatalogs;

/// <summary>De una a diez letras o dígitos. La regla rota no sale del dominio: la raíz responde con la de su catálogo.</summary>
internal sealed partial class OfficialTaxCodeValidator(ValueObject<string> subject) : AbstractRuleValidator<ValueObject<string>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (!Pattern().IsMatch(Subject.GetValue()))
        {
            AddBrokenRule(nameof(OfficialTaxCode), "official_code_invalid");
        }
    }

    [GeneratedRegex(@"\A[A-Z0-9]{1,10}\z", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Pattern();
}

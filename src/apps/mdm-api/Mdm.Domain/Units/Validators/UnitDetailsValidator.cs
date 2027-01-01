using System.Text.RegularExpressions;
using Mdm.Domain.Regional;

namespace Mdm.Domain.Units;

/// <summary>La forma de los datos. Qué magnitudes se convierten, y a qué unidad, lo comprueba el agregado.</summary>
internal sealed partial class UnitDetailsValidator(ValueObject<UnitOfMeasureData> subject) : AbstractRuleValidator<ValueObject<UnitOfMeasureData>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        Check(nameof(data.Name), Name.Create(data.Name).FirstErrorCode());
        Check(nameof(data.UnEce20Code), data.UnEce20Code is null || UnEceCode().IsMatch(data.UnEce20Code) ? null : UnitOfMeasureErrors.Validation.UnEce20CodeInvalid);
        Check(nameof(data.TaxCodes), data.TaxCodes.All(t => CountryCode.Find(t.CountryCode) is not null && TaxCode().IsMatch(t.Code))
            ? null
            : UnitOfMeasureErrors.Validation.TaxCodesInvalid);
        Check(nameof(data.TaxCodes), data.TaxCodes.DistinctBy(t => t.CountryCode).Count() == data.TaxCodes.Count ? null : UnitOfMeasureErrors.Validation.TaxCodesDuplicate);
        Check(nameof(data.Conversion), data.Conversion is null or { Factor: > 0 } ? null : UnitOfMeasureErrors.Validation.FactorInvalid);
    }

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }

    [GeneratedRegex(@"\A[A-Z0-9]{2,3}\z", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex UnEceCode();

    [GeneratedRegex(@"\A[A-Z0-9]{1,10}\z", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex TaxCode();
}

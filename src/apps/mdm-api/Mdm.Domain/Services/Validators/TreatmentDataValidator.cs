namespace Mdm.Domain.Services;

/// <summary>País bien escrito, afectación informada y vigencia en orden.</summary>
internal sealed class TreatmentDataValidator(ValueObject<TreatmentData> subject) : AbstractRuleValidator<ValueObject<TreatmentData>>(subject)
{
    private static readonly TextRule AffectationRule = new(
        "Affectation", TextRule.CatalogCodeMaxLength, ServiceErrors.Validation.AffectationRequired, ServiceErrors.Validation.AffectationTooLong);

    public override void AddRules(RuleContext? context)
    {
        var (country, affectation, detraction, validity) = Subject.GetValue();
        var error = CountryForm.Check(country)
            ?? AffectationRule.Check(affectation)
            ?? (detraction?.Length > TextRule.CatalogCodeMaxLength ? ServiceErrors.Validation.DetractionTooLong : null)
            ?? ValidityPeriod.Create(validity).FirstErrorCode();
        if (error is not null)
        {
            AddBrokenRule(nameof(TreatmentData), error);
        }
    }
}

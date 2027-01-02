namespace Mdm.Domain.TaxCatalogs;

/// <summary>Cada tramo termina después de empezar y su tasa va de 0 a 100 con dos decimales como mucho; ninguno comparte un día con otro.</summary>
internal sealed class RateScheduleValidator(ValueObject<IReadOnlyList<DetractionRate>> subject)
    : AbstractRuleValidator<ValueObject<IReadOnlyList<DetractionRate>>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var rates = Subject.GetValue();
        if (rates.Any(r => r.Validity.To < r.Validity.From))
        {
            AddBrokenRule(nameof(RateSchedule), DomainErrors.Validation.ValidToBeforeValidFrom);
        }

        if (rates.Any(r => r.RatePercent is < 0 or > 100 || decimal.Round(r.RatePercent, 2) != r.RatePercent))
        {
            AddBrokenRule(nameof(RateSchedule), TaxCatalogErrors.RateInvalid);
        }

        // Van por fecha de inicio: si dos se pisan, hay dos seguidos que se pisan.
        if (rates.Zip(rates.Skip(1)).Any(pair => pair.First.Validity.Overlaps(pair.Second.Validity)))
        {
            AddBrokenRule(nameof(RateSchedule), TaxCatalogErrors.RatesOverlap);
        }
    }
}

namespace Mdm.Domain.TaxCatalogs;

/// <summary>Los tramos de la tasa de detracción, por fecha de inicio y sin solape. Puede haber días sin tasa, y puede no haber ninguno.</summary>
public sealed class RateSchedule : ValueObject<IReadOnlyList<DetractionRate>>
{
    public const int MaxRates = 50;

    private RateSchedule(IReadOnlyList<DetractionRate> value) : base(value)
    {
    }

    public static RateSchedule Empty => Create([]);

    public static RateSchedule Create(IEnumerable<DetractionRate> rates) => new([.. rates.OrderBy(r => r.Validity.From)]);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new RateScheduleValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents() => GetValue().Cast<object>();
}

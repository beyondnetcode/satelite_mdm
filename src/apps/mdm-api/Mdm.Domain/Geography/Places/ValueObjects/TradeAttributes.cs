namespace Mdm.Domain.Geography.Places;

/// <summary>Atributos de comercio escritos a mano: alguna función, sin repetir, y el código IATA con su forma.</summary>
public sealed class TradeAttributes : ValueObject<TradeData>
{
    private TradeAttributes(TradeData value) : base(value)
    {
    }

    public static TradeAttributes Create(TradeData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TradeAttributesValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

namespace Mdm.Domain.Regional;

/// <summary>Decimales de una moneda: 0 el peso chileno, 2 el sol, 4 la unidad de fomento.</summary>
public sealed class MinorUnits : ValueObject<int>
{
    public const int Max = 4;

    /// <summary>Lo que vale un dato que no llegó: nunca es válido.</summary>
    private const int Missing = -1;

    private MinorUnits(int value) : base(value)
    {
    }

    public static MinorUnits Create(int? value) => new(value ?? Missing);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new MinorUnitsValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

namespace Mdm.Domain.Regional;

/// <summary>Código numérico de ISO 4217. Es texto: «032» conserva su cero.</summary>
public sealed class CurrencyNumericCode : StringValueObject
{
    private CurrencyNumericCode(string value) : base(value)
    {
    }

    public static CurrencyNumericCode Create(string? value) => new(value ?? string.Empty);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new CurrencyNumericCodeValidator(this));
    }
}

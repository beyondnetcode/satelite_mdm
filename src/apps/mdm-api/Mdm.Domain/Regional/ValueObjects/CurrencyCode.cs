namespace Mdm.Domain.Regional;

/// <summary>Código alfabético de ISO 4217. No se normaliza: «usd» no es un código.</summary>
public sealed class CurrencyCode : StringValueObject
{
    private CurrencyCode(string value) : base(value)
    {
    }

    public static CurrencyCode Create(string? value) => new(value ?? string.Empty);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new CurrencyCodeValidator(this));
    }
}

namespace Mdm.Domain.TaxCatalogs;

/// <summary>El código en la fuente oficial del país, sin su prefijo, recortado y en mayúsculas.</summary>
public sealed class OfficialTaxCode : StringValueObject
{
    public const int MaxLength = 10;

    private OfficialTaxCode(string value) : base(value)
    {
    }

    public static OfficialTaxCode Create(string? value) => new((value ?? string.Empty).Trim().ToUpperInvariant());

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new OfficialTaxCodeValidator(this));
    }
}

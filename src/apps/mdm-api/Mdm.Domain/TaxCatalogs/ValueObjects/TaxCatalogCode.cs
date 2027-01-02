namespace Mdm.Domain.TaxCatalogs;

/// <summary>Código de un registro tributario, recortado y en mayúsculas: el país y después el código, como <c>PE-10</c>.</summary>
public sealed class TaxCatalogCode : StringValueObject
{
    private TaxCatalogCode(string value) : base(value)
    {
    }

    public static TaxCatalogCode Create(string? value) => new((value ?? string.Empty).Trim().ToUpperInvariant());

    public bool IsOf(string countryCode) => GetValue().StartsWith(countryCode + "-", StringComparison.Ordinal);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TaxCatalogCodeValidator(this));
    }
}

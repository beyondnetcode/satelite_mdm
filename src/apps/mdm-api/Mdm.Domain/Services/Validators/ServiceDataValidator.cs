namespace Mdm.Domain.Services;

/// <summary>Nombre, categoría y unidad informados, textos dentro de su largo y vigencia en orden (<c>INV-SRV-09</c>).</summary>
internal sealed class ServiceDataValidator(ValueObject<ServiceData> subject) : AbstractRuleValidator<ValueObject<ServiceData>>(subject)
{
    private static readonly TextRule CategoryRule = new(
        "Category", TextRule.CatalogCodeMaxLength, ServiceErrors.Validation.CategoryRequired, ServiceErrors.Validation.CategoryTooLong);

    private static readonly TextRule UnitRule = new(
        "Unit", TextRule.CatalogCodeMaxLength, ServiceErrors.Validation.UnitRequired, ServiceErrors.Validation.UnitTooLong);

    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        var error = Name.Create(data.Name).FirstErrorCode()
            ?? TooLong(data.InvoiceDescription, ServiceData.MaxInvoiceDescription, ServiceErrors.Validation.InvoiceDescriptionTooLong)
            ?? CategoryRule.Check(data.CategoryCode)
            ?? UnitRule.Check(data.UnitOfMeasureCode)
            ?? TooLong(data.AdditionalDataProfileCode, TextRule.CatalogCodeMaxLength, ServiceErrors.Validation.ProfileTooLong)
            ?? (data.ValidTo < data.ValidFrom ? DomainErrors.Validation.ValidToBeforeValidFrom : null);
        if (error is not null)
        {
            AddBrokenRule(nameof(ServiceData), error);
        }
    }

    private static string? TooLong(string? text, int max, string error) => text?.Length > max ? error : null;
}

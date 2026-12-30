namespace Mdm.Domain.Locations;

/// <summary>Primera línea obligatoria, longitudes máximas y forma del país.</summary>
internal sealed class PostalAddressValidator(ValueObject<PostalAddress> subject) : AbstractRuleValidator<ValueObject<PostalAddress>>(subject)
{
    private static readonly TextRule Line1Rule = new(
        "Line1", PostalAddress.MaxLine, AddressErrors.Validation.Line1Required, AddressErrors.Validation.Line1TooLong);

    public override void AddRules(RuleContext? context)
    {
        var address = Subject.GetValue();
        Check(nameof(PostalAddress.Line1), Line1Rule.Check(address.Line1));
        Check(nameof(PostalAddress.CountryCode), CountryForm.Check(address.CountryCode));
        Check(nameof(PostalAddress.GeoPlaceId), address.GeoPlaceId == Guid.Empty ? AddressErrors.Validation.GeoPlaceIdInvalid : null);
        Fit(nameof(PostalAddress.Line2), address.Line2, PostalAddress.MaxLine);
        Fit(nameof(PostalAddress.LocalityText), address.LocalityText, PostalAddress.MaxAreaText);
        Fit(nameof(PostalAddress.AdministrativeAreaText), address.AdministrativeAreaText, PostalAddress.MaxAreaText);
        Fit(nameof(PostalAddress.PostalCode), address.PostalCode, PostalAddress.MaxPostalCode);
        Fit(nameof(PostalAddress.Reference), address.Reference, PostalAddress.MaxLine);
    }

    private void Fit(string property, string? value, int max) => Check(property, value?.Length > max ? AddressErrors.Validation.TextTooLong : null);

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }
}

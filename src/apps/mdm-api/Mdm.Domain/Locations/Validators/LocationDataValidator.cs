namespace Mdm.Domain.Locations;

/// <summary>Nombre, tipo, país y vigencia; la dirección y el punto, con sus propias reglas; y al menos una forma de situarla.</summary>
internal sealed class LocationDataValidator(ValueObject<LocationData> subject) : AbstractRuleValidator<ValueObject<LocationData>>(subject)
{
    private static readonly TextRule NameRule = new(
        "Name", Name.MaxLength, DomainErrors.Validation.NameRequired, DomainErrors.Validation.NameTooLong);

    private static readonly TextRule TypeCodeRule = new(
        "TypeCode", TextRule.CatalogCodeMaxLength, LocationErrors.Validation.TypeCodeRequired, LocationErrors.Validation.TypeCodeTooLong);

    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        Check(nameof(LocationData.Name), NameRule.Check(data.Name));
        Check(nameof(LocationData.TypeCode), TypeCodeRule.Check(data.TypeCode));
        Check(nameof(LocationData.CountryCode), CountryForm.Check(data.CountryCode));
        Check(nameof(LocationData.GeoPlaceId), data.GeoPlaceId == Guid.Empty ? AddressErrors.Validation.GeoPlaceIdInvalid : null);
        Check(nameof(LocationData.ParentLocationId), data.ParentLocationId == Guid.Empty ? LocationErrors.Validation.ParentIdInvalid : null);
        Check(nameof(LocationData.Validity), ValidityPeriod.Create(data.Validity).FirstErrorCode());
        Check(nameof(LocationData.Address), data.Address is { } address ? AddressDetails.Create(address).FirstErrorCode() : null);
        Check(nameof(LocationData.Point), data.Point is { } point ? GeoPosition.Create(point).FirstErrorCode() : null);
        Check(nameof(LocationData.HasPosition), data.HasPosition ? null : LocationErrors.Validation.PositionRequired);
    }

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }
}

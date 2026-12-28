namespace Mdm.Application.Locations;

using FluentValidation;
using Mdm.Application.Common;
using Mdm.Application.Common.Validation;
using Mdm.Application.Parties;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

internal sealed class LocationAddressInputValidator : AbstractValidator<LocationAddressInput>
{
    public LocationAddressInputValidator()
    {
        RuleFor(a => a.Line1).MustBeText(new TextLimit(200, AddressErrors.Validation.Line1Required, AddressErrors.Validation.Line1TooLong));
        RuleFor(a => a.Line2).MustFit(200, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.LocalityText).MustFit(100, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.AdministrativeAreaText).MustFit(100, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.PostalCode).MustFit(20, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.Reference).MustFit(200, AddressErrors.Validation.TextTooLong);
    }
}

internal sealed class GeoPointInputValidator : AbstractValidator<GeoPointInput>
{
    /// <summary>El reloj de quien mide puede ir un poco adelantado.</summary>
    private static readonly TimeSpan ClockSkew = TimeSpan.FromMinutes(5);

    public GeoPointInputValidator(TimeProvider clock)
    {
        RuleFor(p => p.Latitude).Must(IsLatitude).WithMessage(LocationErrors.Validation.LatitudeInvalid);
        RuleFor(p => p.Longitude).Must(IsLongitude).WithMessage(LocationErrors.Validation.LongitudeInvalid);
        RuleFor(p => p.ElevationMeters)
            .Must(v => v is null or (>= GeoPoint.MinElevation and <= GeoPoint.MaxElevation)).WithMessage(LocationErrors.Validation.ElevationInvalid);
        RuleFor(p => p.Precision).Must(v => GeographyLiterals.Find<GeoPrecision>(v) is not null).WithMessage(LocationErrors.Validation.PrecisionInvalid);
        RuleFor(p => p.Source).Must(v => GeographyLiterals.Find<GeoPointSource>(v) is not null).WithMessage(LocationErrors.Validation.PointSourceInvalid);
        RuleFor(p => p.CapturedAt).Must(v => v is null || v <= clock.GetUtcNow() + ClockSkew).WithMessage(LocationErrors.Validation.CapturedAtInvalid);
    }

    internal static bool IsLatitude(decimal? value) => value is >= -GeoPoint.MaxLatitude and <= GeoPoint.MaxLatitude;

    internal static bool IsLongitude(decimal? value) => value is >= -GeoPoint.MaxLongitude and <= GeoPoint.MaxLongitude;
}

internal sealed class LocationInputValidator : AbstractValidator<LocationInput>
{
    public LocationInputValidator(TimeProvider clock)
    {
        RuleFor(l => l.Name).MustBeText(new TextLimit(200, DomainErrors.Validation.NameRequired, DomainErrors.Validation.NameTooLong));
        RuleFor(l => l.LocationTypeCode).MustBeText(new TextLimit(
            PartyValidationRules.CatalogCodeMaxLength, LocationErrors.Validation.TypeCodeRequired, LocationErrors.Validation.TypeCodeTooLong));
        RuleFor(l => l.CountryCode).MustBeCountry();
        RuleFor(l => l.GeoPlaceId).Must(id => id != Guid.Empty).WithMessage(AddressErrors.Validation.GeoPlaceIdInvalid);
        RuleFor(l => l.ParentLocationId).Must(id => id != Guid.Empty).WithMessage(LocationErrors.Validation.ParentIdInvalid);
        RuleFor(l => l.ValidTo)
            .Must((l, to) => to is null || to >= (l.ValidFrom ?? BusinessClock.Today(clock))).WithMessage(PartyErrors.Validation.ValidToBeforeValidFrom);
        RuleFor(l => l.Address!).SetValidator(new LocationAddressInputValidator()).When(l => l.Address is not null);
        RuleFor(l => l.Point!).SetValidator(new GeoPointInputValidator(clock)).When(l => l.Point is not null);
    }
}

internal sealed class LocationIdentifierInputValidator : AbstractValidator<LocationIdentifierInput>
{
    public LocationIdentifierInputValidator(TimeProvider clock)
    {
        RuleFor(i => i.Scheme).Must(v => v is not null && LocationSchemes.All.Contains(v)).WithMessage(LocationErrors.Validation.SchemeInvalid);
        RuleFor(i => i.Value).MustBeText(new TextLimit(
            PartyValidationRules.CatalogCodeMaxLength, PartyErrors.Validation.IdentifierValueRequired, PartyErrors.Validation.IdentifierValueTooLong));
        RuleFor(i => i.ExternalSystemId).Must(id => id != Guid.Empty).WithMessage(LocationErrors.Validation.ExternalSystemIdInvalid);
        RuleFor(i => i.ValidTo)
            .Must((i, to) => to is null || to >= (i.ValidFrom ?? BusinessClock.Today(clock))).WithMessage(PartyErrors.Validation.ValidToBeforeValidFrom);
    }
}

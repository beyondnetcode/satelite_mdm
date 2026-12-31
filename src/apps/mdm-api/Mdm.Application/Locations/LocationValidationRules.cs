namespace Mdm.Application.Locations;

using FluentValidation;
using Mdm.Application.Common;
using Mdm.Application.Common.Validation;
using Mdm.Application.Parties;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Lo que no se puede leer como un punto: coordenadas que faltan y literales desconocidos. Los rangos los comprueba el dominio.</summary>
internal sealed class GeoPointInputValidator : AbstractValidator<GeoPointInput>
{
    /// <summary>El reloj de quien mide puede ir un poco adelantado.</summary>
    private static readonly TimeSpan ClockSkew = TimeSpan.FromMinutes(5);

    public GeoPointInputValidator(TimeProvider clock)
    {
        RuleFor(p => p.Latitude).NotNull().WithMessage(LocationErrors.Validation.LatitudeInvalid);
        RuleFor(p => p.Longitude).NotNull().WithMessage(LocationErrors.Validation.LongitudeInvalid);
        RuleFor(p => p.Precision).Must(v => GeographyLiterals.Find<GeoPrecision>(v) is not null).WithMessage(LocationErrors.Validation.PrecisionInvalid);
        RuleFor(p => p.Source).Must(v => GeographyLiterals.Find<GeoPointSource>(v) is not null).WithMessage(LocationErrors.Validation.PointSourceInvalid);
        RuleFor(p => p.CapturedAt).Must(v => v is null || v <= clock.GetUtcNow() + ClockSkew).WithMessage(LocationErrors.Validation.CapturedAtInvalid);
    }
}

internal sealed class LocationInputValidator : AbstractValidator<LocationInput>
{
    public LocationInputValidator(TimeProvider clock)
    {
        // Sin un punto legible no hay datos que preguntarle al dominio.
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(l => l.Point!).SetValidator(new GeoPointInputValidator(clock)).When(l => l.Point is not null);
        RuleFor(l => l).MustHold(l => LocationDetails.Create(l.ToData(BusinessClock.Today(clock), clock.GetUtcNow())).FirstErrorCode());
    }
}

internal sealed class LocationIdentifierInputValidator : AbstractValidator<LocationIdentifierInput>
{
    public LocationIdentifierInputValidator(TimeProvider clock)
    {
        RuleFor(i => i).MustHold(i => LocationIdentifierCode.Create(i.ToKey()).FirstErrorCode()
            ?? ValidityPeriod.Create(i.ToValidity(BusinessClock.Today(clock))).FirstErrorCode());
    }
}

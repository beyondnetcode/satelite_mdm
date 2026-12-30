namespace Mdm.Domain.Locations;

/// <summary>Coordenadas y elevación en su rango; el código de la fuente, solo en un punto geocodificado y ahí siempre.</summary>
internal sealed class GeoPointValidator(ValueObject<GeoPoint> subject) : AbstractRuleValidator<ValueObject<GeoPoint>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var point = Subject.GetValue();
        if (Math.Abs(point.Latitude) > GeoPoint.MaxLatitude)
        {
            AddBrokenRule(nameof(GeoPoint.Latitude), LocationErrors.Validation.LatitudeInvalid);
        }

        if (Math.Abs(point.Longitude) > GeoPoint.MaxLongitude)
        {
            AddBrokenRule(nameof(GeoPoint.Longitude), LocationErrors.Validation.LongitudeInvalid);
        }

        if (point.ElevationMeters is < GeoPoint.MinElevation or > GeoPoint.MaxElevation)
        {
            AddBrokenRule(nameof(GeoPoint.ElevationMeters), LocationErrors.Validation.ElevationInvalid);
        }

        if (point.Source == GeoPointSource.Geocoded != point.SourceCode is not null)
        {
            AddBrokenRule(
                nameof(GeoPoint.SourceCode),
                point.SourceCode is null ? LocationErrors.Validation.PointSourceCodeRequired : LocationErrors.Validation.PointSourceCodeNotAllowed);
        }
    }
}

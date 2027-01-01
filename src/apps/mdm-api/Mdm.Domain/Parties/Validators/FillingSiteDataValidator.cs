namespace Mdm.Domain.Parties;

/// <summary>Tipo, nombre, vigencia, punto, capacidad y textos que caben.</summary>
internal sealed class FillingSiteDataValidator(ValueObject<FillingSiteData> subject) : AbstractRuleValidator<ValueObject<FillingSiteData>>(subject)
{
    private const decimal MaxLatitude = 90;
    private const decimal MaxLongitude = 180;

    /// <summary>Los decimales de la columna: <c>decimal(9,6)</c>.</summary>
    private const int Decimals = 6;

    private static readonly TextRule KindCodeRule = new(
        "KindCode", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.KindCodeRequired, PartyErrors.Validation.KindCodeTooLong);

    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        if (Check(data) is { } error)
        {
            AddBrokenRule(nameof(FillingSiteData), error);
        }
    }

    /// <summary>¿Cabe entre uno y el máximo de contenedores a la vez? Sin dato, no se precisa.</summary>
    internal static string? CheckCapacity(int? value) =>
        value is < 1 or > FillingSiteData.MaxCapacity ? PartyFillingSiteErrors.Validation.CapacityOutOfRange : null;

    private static string? Check(FillingSiteData data) =>
        Name.Create(data.Name).FirstErrorCode()
        ?? KindCodeRule.Check(data.KindCode)
        ?? ValidityPeriod.Create(data.Validity).FirstErrorCode()
        ?? CheckPoint(data.Point)
        ?? CheckText(data.AccessReference, FillingSiteData.MaxAccessReference, PartyFillingSiteErrors.Validation.AccessReferenceTooLong)
        ?? CheckCapacity(data.MaxSimultaneousContainers)
        ?? CheckText(data.ScheduleNotes, FillingSiteData.MaxScheduleNotes, PartyFillingSiteErrors.Validation.ScheduleNotesTooLong)
        ?? CheckText(data.Observations, FillingSiteData.MaxObservations, PartyBusinessUnitErrors.Validation.ObservationsTooLong);

    internal static string? CheckText(string? text, int maxLength, string error) => text?.Length > maxLength ? error : null;

    private static string? CheckPoint(FillingPoint? point)
    {
        if (point is null)
        {
            return null;
        }

        if (point is not { Latitude: { } latitude, Longitude: { } longitude })
        {
            return PartyFillingSiteErrors.Validation.LocationIncomplete;
        }

        return IsAxis(latitude, MaxLatitude) && IsAxis(longitude, MaxLongitude)
            && point.GeofenceRadiusMeters is null or (>= FillingPoint.MinRadius and <= FillingPoint.MaxRadius)
                ? null
                : PartyFillingSiteErrors.Validation.LocationInvalid;
    }

    private static bool IsAxis(decimal value, decimal limit) => Math.Abs(value) <= limit && decimal.Round(value, Decimals) == value;
}

namespace Mdm.Domain.Parties;

/// <summary>Nombre, capacidad y observaciones que caben.</summary>
internal sealed class FillingZoneDataValidator(ValueObject<FillingZoneData> subject) : AbstractRuleValidator<ValueObject<FillingZoneData>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        var error = Name.Create(data.Name).FirstErrorCode()
            ?? FillingSiteDataValidator.CheckCapacity(data.MaxSimultaneousContainers)
            ?? FillingSiteDataValidator.CheckText(data.Observations, FillingSiteData.MaxObservations, PartyBusinessUnitErrors.Validation.ObservationsTooLong);
        if (error is not null)
        {
            AddBrokenRule(nameof(FillingZoneData), error);
        }
    }
}

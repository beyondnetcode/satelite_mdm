using Mdm.Domain.Parties;

namespace Mdm.Domain.Services;

/// <summary>Empresa y unidad informadas, y vigencia en orden.</summary>
internal sealed class NewUsageAssignmentValidator(ValueObject<NewUsageAssignment> subject) : AbstractRuleValidator<ValueObject<NewUsageAssignment>>(subject)
{
    private static readonly TextRule UnitRule = new(
        "BusinessUnit",
        TextRule.CatalogCodeMaxLength,
        PartyBusinessUnitErrors.Validation.BusinessUnitCodeRequired,
        PartyBusinessUnitErrors.Validation.BusinessUnitCodeTooLong);

    public override void AddRules(RuleContext? context)
    {
        var ((partyId, unit), validity) = Subject.GetValue();
        var error = (partyId == Guid.Empty ? ServiceErrors.Validation.PartyIdRequired : null)
            ?? UnitRule.Check(unit)
            ?? ValidityPeriod.Create(validity).FirstErrorCode();
        if (error is not null)
        {
            AddBrokenRule(nameof(NewUsageAssignment), error);
        }
    }
}

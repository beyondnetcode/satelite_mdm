namespace Mdm.Domain.Parties;

/// <summary>Unidad informada, fechas en orden y el resto, como en un cambio.</summary>
internal sealed class NewAssignmentValidator(ValueObject<NewAssignment> subject) : AbstractRuleValidator<ValueObject<NewAssignment>>(subject)
{
    private static readonly TextRule UnitRule = new(
        "BusinessUnit",
        TextRule.CatalogCodeMaxLength,
        PartyBusinessUnitErrors.Validation.BusinessUnitCodeRequired,
        PartyBusinessUnitErrors.Validation.BusinessUnitCodeTooLong);

    public override void AddRules(RuleContext? context)
    {
        var assignment = Subject.GetValue();
        var error = UnitRule.Check(assignment.BusinessUnitCode)
            ?? ValidityPeriod.Create(assignment.Validity).FirstErrorCode()
            ?? AssignmentDetails.Create(assignment.Terms).FirstErrorCode();
        if (error is not null)
        {
            AddBrokenRule(nameof(NewAssignment), error);
        }
    }
}

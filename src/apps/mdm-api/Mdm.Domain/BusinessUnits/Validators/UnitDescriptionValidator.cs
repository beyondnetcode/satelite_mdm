namespace Mdm.Domain.BusinessUnits;

/// <summary>Cabe en su columna.</summary>
internal sealed class UnitDescriptionValidator(ValueObject<string> subject) : AbstractRuleValidator<ValueObject<string>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (Subject.GetValue().Length > UnitDescription.MaxLength)
        {
            AddBrokenRule(nameof(UnitDescription), BusinessUnitErrors.Validation.DescriptionTooLong);
        }
    }
}

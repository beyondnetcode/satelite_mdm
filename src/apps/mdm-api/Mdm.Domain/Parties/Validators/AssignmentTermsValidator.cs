namespace Mdm.Domain.Parties;

/// <summary>Observaciones que caben y hasta veinte sistemas, cada uno con su código.</summary>
internal sealed class AssignmentTermsValidator(ValueObject<AssignmentTerms> subject) : AbstractRuleValidator<ValueObject<AssignmentTerms>>(subject)
{
    private static readonly TextRule SystemRule = new(
        "System",
        TextRule.CatalogCodeMaxLength,
        PartyBusinessUnitErrors.Validation.SystemCodeRequired,
        PartyBusinessUnitErrors.Validation.SystemCodeTooLong);

    public override void AddRules(RuleContext? context)
    {
        if (Check(Subject.GetValue()) is { } error)
        {
            AddBrokenRule(nameof(AssignmentTerms), error);
        }
    }

    private static string? Check(AssignmentTerms terms)
    {
        if (terms.Observations?.Length > AssignmentTerms.MaxObservations)
        {
            return PartyBusinessUnitErrors.Validation.ObservationsTooLong;
        }

        return terms.Systems.Count > AssignmentTerms.MaxSystems
            ? PartyBusinessUnitErrors.Validation.TooManySystems
            : terms.Systems.Select(CheckSystem).FirstOrDefault(e => e is not null);
    }

    private static string? CheckSystem(NewSystemUse system) =>
        SystemRule.Check(system.SystemCode)
        ?? (system.InstanceCode?.Length > TextRule.CatalogCodeMaxLength ? PartyBusinessUnitErrors.Validation.SystemInstanceCodeTooLong : null);
}

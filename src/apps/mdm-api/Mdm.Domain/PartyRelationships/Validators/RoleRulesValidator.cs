using Mdm.Domain.Parties;

namespace Mdm.Domain.PartyRelationships;

/// <summary>En cada extremo: pocos códigos, todos informados y sin repetir.</summary>
internal sealed class RoleRulesValidator(ValueObject<RoleRules> subject) : AbstractRuleValidator<ValueObject<RoleRules>>(subject)
{
    private static readonly TextRule CodeRule = new(
        "RoleType", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.RoleTypeCodeRequired, PartyErrors.Validation.RoleTypeCodeTooLong);

    public override void AddRules(RuleContext? context)
    {
        var (from, to) = Subject.GetValue();
        if ((Check(from) ?? Check(to)) is { } error)
        {
            AddBrokenRule(nameof(RoleRules), error);
        }
    }

    private static string? Check(IReadOnlyList<string> codes)
    {
        if (codes.Count > RoleRules.MaxCodes)
        {
            return RelationshipKindErrors.Validation.RoleTypeCodesTooMany;
        }

        return codes.Select(CodeRule.Check).FirstOrDefault(e => e is not null)
            ?? (codes.Distinct(StringComparer.Ordinal).Count() == codes.Count ? null : RelationshipKindErrors.Validation.RoleTypeCodesDuplicate);
    }
}

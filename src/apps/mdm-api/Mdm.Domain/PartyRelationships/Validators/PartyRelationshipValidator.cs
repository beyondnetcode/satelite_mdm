using Mdm.Domain.Parties;

namespace Mdm.Domain.PartyRelationships;

/// <summary>Dos socios distintos, un tipo y fechas en orden. Primero la forma (400) y después la referencia a sí mismo (422).</summary>
internal sealed class PartyRelationshipValidator(PartyRelationship subject) : AbstractRuleValidator<PartyRelationship>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (Check(Subject.Terms) is { } error)
        {
            AddBrokenRule(nameof(PartyRelationship.Terms), error);
        }
    }

    private static string? Check(RelationshipTerms terms) =>
        PartyRelationship.CheckForm(terms) ?? (terms.FromPartyId == terms.ToPartyId ? PartyRelationshipErrors.SelfReference : null);
}

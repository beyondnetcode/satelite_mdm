namespace Mdm.Domain.Geography.PostalZones;

/// <summary>Hasta 500 lugares y ninguno repetido.</summary>
internal sealed class CoveredPlacesValidator(ValueObject<IReadOnlyList<Guid>> subject) : AbstractRuleValidator<ValueObject<IReadOnlyList<Guid>>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (!PostalZone.AreValid(Subject.GetValue()))
        {
            AddBrokenRule(nameof(PostalZoneState.PlaceIds), PostalZoneErrors.PlacesInvalid);
        }
    }
}

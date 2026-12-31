namespace Mdm.Domain.Geography.PostalZones;

/// <summary>La zona es de un país. Código, vigencia, fuente y lugares traen sus propias reglas.</summary>
internal sealed class PostalZoneValidator(PostalZone subject) : AbstractRuleValidator<PostalZone>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (CountryForm.Check(Subject.State.CountryCode) is { } error)
        {
            AddBrokenRule(nameof(PostalZoneState.CountryCode), error);
        }
    }
}

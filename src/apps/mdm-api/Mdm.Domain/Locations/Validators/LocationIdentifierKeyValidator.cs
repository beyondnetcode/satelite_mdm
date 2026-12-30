using Mdm.Domain.Parties;

namespace Mdm.Domain.Locations;

/// <summary>Esquema conocido, valor informado y, solo en el código de un sistema externo, de qué sistema es.</summary>
internal sealed class LocationIdentifierKeyValidator(ValueObject<LocationIdentifierKey> subject) : AbstractRuleValidator<ValueObject<LocationIdentifierKey>>(subject)
{
    private static readonly TextRule IdentifierValueRule = new(
        "Value", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.IdentifierValueRequired, PartyErrors.Validation.IdentifierValueTooLong);

    public override void AddRules(RuleContext? context)
    {
        if (ErrorOf(Subject.GetValue()) is { } error)
        {
            AddBrokenRule(nameof(LocationIdentifierKey), error);
        }
    }

    private static string? ErrorOf(LocationIdentifierKey key)
    {
        if (!LocationSchemes.All.Contains(key.Scheme))
        {
            return LocationErrors.Validation.SchemeInvalid;
        }

        if (key.ExternalSystemId == Guid.Empty)
        {
            return LocationErrors.Validation.ExternalSystemIdInvalid;
        }

        return IdentifierValueRule.Check(key.Value)
            ?? ExternalSystemErrorOf(key)
            ?? (key.Scheme == LocationSchemes.Gln && !LocationSchemes.IsGln(key.Value) ? LocationErrors.Validation.GlnInvalid : null);
    }

    private static string? ExternalSystemErrorOf(LocationIdentifierKey key)
    {
        if (key.Scheme == LocationSchemes.Erp == key.ExternalSystemId is not null)
        {
            return null;
        }

        return key.ExternalSystemId is null ? LocationErrors.Validation.ExternalSystemRequired : LocationErrors.Validation.ExternalSystemNotAllowed;
    }
}

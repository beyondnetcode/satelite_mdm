namespace Mdm.Domain.Locations;

/// <summary>Lo que cruza los datos de la ubicación con su identidad: no se contiene a sí misma.</summary>
internal sealed class LocationValidator(Location subject) : AbstractRuleValidator<Location>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (Subject.Data.ParentLocationId == Subject.LocationId)
        {
            AddBrokenRule(nameof(LocationData.ParentLocationId), LocationErrors.ParentCycle);
        }
    }
}

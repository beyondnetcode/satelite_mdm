namespace Mdm.Domain.Services;

/// <summary>Lo que cruza las partes del servicio: uno o dos usos, sin repetir clase (<c>INV-SRV-02</c>).</summary>
internal sealed class ServiceValidator(Service subject) : AbstractRuleValidator<Service>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var kinds = Subject.Usages.Select(u => u.Kind.Id).ToList();
        if (kinds.Count == 0)
        {
            AddBrokenRule(nameof(Service.Usages), ServiceErrors.Validation.UsagesCount);
        }
        else if (kinds.Distinct().Count() != kinds.Count)
        {
            AddBrokenRule(nameof(Service.Usages), ServiceErrors.UsageDuplicate);
        }
    }
}

namespace Mdm.Domain.Parties;

/// <summary>El vínculo dice con qué socio es.</summary>
internal sealed class TenantCompanyValidator(TenantCompany subject) : AbstractRuleValidator<TenantCompany>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (Subject.PartyId == Guid.Empty)
        {
            AddBrokenRule(nameof(TenantCompany.PartyId), DomainErrors.Validation.IdRequired);
        }
    }
}

namespace Mdm.Domain.Organization.Tenant;

/// <summary>Nombre, referencia de la empresa si la hay y tipo de organización.</summary>
internal sealed class TenantProfileValidator(ValueObject<TenantGeneralData> subject) : AbstractRuleValidator<ValueObject<TenantGeneralData>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        Check(nameof(TenantGeneralData.Name), data.Name.FirstErrorCode());
        Check(nameof(TenantGeneralData.CompanyReference), data.CompanyReference.FirstErrorCode());
        Check(nameof(TenantGeneralData.Type), data.Type is null ? DomainErrors.Tenant.OrganizationTypeRequired : null);
    }

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }
}

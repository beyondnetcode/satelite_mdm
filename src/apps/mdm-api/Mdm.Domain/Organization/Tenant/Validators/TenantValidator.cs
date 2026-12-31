namespace Mdm.Domain.Organization.Tenant;

/// <summary>
/// Identidad, código y datos generales; y un tenant no es su propia matriz. La forma va aquí y antes que la matriz porque la shell no
/// mira los objetos de valor si ya falló una regla del agregado: si no, taparía un dato mal escrito.
/// </summary>
internal sealed class TenantValidator(Tenant subject) : AbstractRuleValidator<Tenant>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var profile = TenantProfile.Create(new TenantGeneralData(Subject.Name, Subject.Type, Subject.CompanyReference));
        Check(nameof(Tenant.TenantId), Subject.TenantId.FirstErrorCode());
        Check(nameof(Tenant.Code), Subject.Code.FirstErrorCode());
        Check(nameof(TenantProfile), profile.FirstErrorCode());
        Check(nameof(Tenant.ParentTenantId), Subject.ParentTenantId?.GetValue() == Subject.TenantId.GetValue() ? DomainErrors.Tenant.ParentInvalid : null);
    }

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }
}

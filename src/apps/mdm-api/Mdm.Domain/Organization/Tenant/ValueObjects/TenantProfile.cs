namespace Mdm.Domain.Organization.Tenant;

/// <summary>Los datos generales de un tenant, comprobados: los mismos al darlo de alta y al editarlo.</summary>
public sealed class TenantProfile : ValueObject<TenantGeneralData>
{
    private TenantProfile(TenantGeneralData value) : base(value)
    {
    }

    public static TenantProfile Create(TenantGeneralData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TenantProfileValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

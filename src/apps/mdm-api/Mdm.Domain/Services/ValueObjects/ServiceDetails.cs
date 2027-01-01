namespace Mdm.Domain.Services;

/// <summary>Los datos que describen el servicio, con forma válida. Si sus códigos existen y se ofrecen lo dicen los catálogos.</summary>
public sealed class ServiceDetails : ValueObject<ServiceData>
{
    private ServiceDetails(ServiceData value) : base(value)
    {
    }

    public static ServiceDetails Create(ServiceData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new ServiceDataValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

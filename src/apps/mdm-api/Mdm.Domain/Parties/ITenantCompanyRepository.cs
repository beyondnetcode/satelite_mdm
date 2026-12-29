namespace Mdm.Domain.Parties;

/// <summary>Puerto de persistencia de la empresa del tenant de la petición (ADR-0010): nunca se dice cuál, porque solo hay una.</summary>
public interface ITenantCompanyRepository
{
    Task<TenantCompany?> GetAsync(CancellationToken cancellationToken = default);

    Task AddAsync(TenantCompany company, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="TenantCompany.PersistedVersion"/>.</summary>
    Task UpdateAsync(TenantCompany company, CancellationToken cancellationToken = default);

    /// <summary>Quita el vínculo, con la misma concurrencia. El socio no cambia.</summary>
    Task RemoveAsync(TenantCompany company, CancellationToken cancellationToken = default);
}

namespace Mdm.Domain.BusinessUnits;

/// <summary>Puerto de escritura del catálogo de unidades de negocio. No confirma: lo hace la unidad de trabajo de la petición.</summary>
public interface IBusinessUnitRepository
{
    /// <summary>Por su código exacto, activa o no; nula si no existe.</summary>
    Task<BusinessUnit?> GetAsync(string code, CancellationToken cancellationToken = default);

    Task AddAsync(BusinessUnit unit, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="BusinessUnit.PersistedVersion"/>.</summary>
    Task UpdateAsync(BusinessUnit unit, CancellationToken cancellationToken = default);
}

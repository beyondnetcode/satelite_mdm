namespace Mdm.Domain.ServiceCategories;

/// <summary>Puerto de escritura de las categorías de servicio. No confirma: lo hace la unidad de trabajo de la petición.</summary>
public interface IServiceCategoryRepository
{
    /// <summary>
    /// Espera a que terminen las escrituras de servicios que ya leyeron el catálogo, y retiene las siguientes hasta soltarlo: sin él, un servicio
    /// podría quedarse con una categoría que se está desactivando (D-130).
    /// </summary>
    Task<IAsyncDisposable> LockAsync(CancellationToken cancellationToken = default);

    /// <summary>Por su código exacto, activa o no; nula si no existe.</summary>
    Task<ServiceCategory?> GetAsync(string code, CancellationToken cancellationToken = default);

    Task AddAsync(ServiceCategory category, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="ServiceCategory.PersistedVersion"/>.</summary>
    Task UpdateAsync(ServiceCategory category, CancellationToken cancellationToken = default);
}

namespace Mdm.Domain.TaxCatalogs;

/// <summary>Puerto de escritura de los dos catálogos tributarios. No confirma: lo hace la unidad de trabajo de la petición.</summary>
public interface ITaxCatalogRepository
{
    /// <summary>
    /// Espera a que terminen las escrituras de servicios que ya leyeron los catálogos, y retiene las siguientes hasta soltarlo: sin él, un
    /// servicio podría elegir o publicar un código que se está desactivando (INV-SRV-05).
    /// </summary>
    Task<IAsyncDisposable> LockAsync(CancellationToken cancellationToken = default);

    /// <summary>Por su país y su código exactos, activo o no; nulo si no existe.</summary>
    Task<TaxCatalogEntry?> GetAsync(TaxCatalogKey key, CancellationToken cancellationToken = default);

    /// <summary>¿Otro código de ese país, activo o no, tiene ya ese código oficial?</summary>
    Task<bool> OfficialCodeExistsAsync(TaxCatalogEntry entry, CancellationToken cancellationToken = default);

    Task AddAsync(TaxCatalogEntry entry, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="TaxCatalogEntry.PersistedVersion"/>.</summary>
    Task UpdateAsync(TaxCatalogEntry entry, CancellationToken cancellationToken = default);
}

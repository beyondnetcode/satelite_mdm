namespace Mdm.Domain.Units;

/// <summary>Puerto de escritura de las unidades de medida. No confirma: lo hace la unidad de trabajo de la petición.</summary>
public interface IUnitOfMeasureRepository
{
    /// <summary>
    /// Espera a que terminen las escrituras de servicios que ya leyeron el catálogo, y retiene las siguientes hasta soltarlo: sin él, un servicio
    /// podría quedarse con una unidad que se está desactivando (D-130).
    /// </summary>
    Task<IAsyncDisposable> LockAsync(CancellationToken cancellationToken = default);

    /// <summary>Por su código exacto, activa o no; nula si no existe.</summary>
    Task<UnitOfMeasure?> GetAsync(string code, CancellationToken cancellationToken = default);

    Task AddAsync(UnitOfMeasure unit, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="UnitOfMeasure.PersistedVersion"/>.</summary>
    Task UpdateAsync(UnitOfMeasure unit, CancellationToken cancellationToken = default);
}

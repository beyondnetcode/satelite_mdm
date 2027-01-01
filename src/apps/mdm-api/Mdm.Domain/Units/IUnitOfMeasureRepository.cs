namespace Mdm.Domain.Units;

/// <summary>Puerto de escritura de las unidades de medida. No confirma: lo hace la unidad de trabajo de la petición.</summary>
public interface IUnitOfMeasureRepository
{
    /// <summary>Por su código exacto, activa o no; nula si no existe.</summary>
    Task<UnitOfMeasure?> GetAsync(string code, CancellationToken cancellationToken = default);

    Task AddAsync(UnitOfMeasure unit, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="UnitOfMeasure.PersistedVersion"/>.</summary>
    Task UpdateAsync(UnitOfMeasure unit, CancellationToken cancellationToken = default);
}

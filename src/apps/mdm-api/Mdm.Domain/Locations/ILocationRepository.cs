using Mdm.Domain.ExternalSystems;

namespace Mdm.Domain.Locations;

/// <summary>Puerto de persistencia de las ubicaciones. Solo ve las del tenant de la petición (ADR-0010).</summary>
public interface ILocationRepository
{
    Task<Location?> GetAsync(Guid id, CancellationToken cancellationToken = default);

    Task<LocationCatalogs> GetCatalogsAsync(CancellationToken cancellationToken = default);

    Task<bool> CodeExistsAsync(Code code, CancellationToken cancellationToken = default);

    /// <summary>
    /// Retiene las demás altas de identificadores del tenant hasta soltarlo. El índice único solo cubre los que no tienen fin: sin él, dos altas a la
    /// vez podrían repetir uno con fecha de fin (D-130).
    /// </summary>
    Task<IAsyncDisposable> LockIdentifiersAsync(CancellationToken cancellationToken = default);

    /// <summary>¿Algún identificador igual del tenant coincide con esas fechas?</summary>
    Task<bool> IdentifierExistsAsync(LocationIdentifierKey key, Validity validity, CancellationToken cancellationToken = default);

    /// <summary>En qué estado está ese sistema del catálogo del tenant; nulo si no existe.</summary>
    Task<ExternalSystemState?> FindExternalSystemAsync(Guid id, CancellationToken cancellationToken = default);

    /// <summary>Esa ubicación y las que la contienen, de dentro afuera; vacío si no existe.</summary>
    Task<IReadOnlyList<Guid>> ChainOfAsync(Guid id, CancellationToken cancellationToken = default);

    Task AddAsync(Location location, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="Location.PersistedVersion"/>.</summary>
    Task UpdateAsync(Location location, CancellationToken cancellationToken = default);
}

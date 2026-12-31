namespace Mdm.Domain.ExternalSystems;

/// <summary>Puerto de persistencia de los sistemas externos. Solo ve los del tenant de la petición (ADR-0010).</summary>
public interface IExternalSystemRepository
{
    /// <summary>Por su código exacto; nulo si no existe.</summary>
    Task<ExternalSystem?> GetAsync(string code, CancellationToken cancellationToken = default);

    Task AddAsync(ExternalSystem system, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="ExternalSystem.PersistedVersion"/>.</summary>
    Task UpdateAsync(ExternalSystem system, CancellationToken cancellationToken = default);
}

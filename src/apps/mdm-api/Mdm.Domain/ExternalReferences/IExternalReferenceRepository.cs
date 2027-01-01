namespace Mdm.Domain.ExternalReferences;

/// <summary>Puerto de persistencia de las referencias externas. Solo ve las del tenant de la petición (ADR-0010).</summary>
public interface IExternalReferenceRepository
{
    /// <summary>La de ese servicio o, sin servicio, la de un socio, una sede o un rol. Las de un servicio piden otro permiso: no salen sin él.</summary>
    Task<ExternalReference?> GetAsync(Guid id, Guid? serviceId, CancellationToken cancellationToken = default);

    Task<ReferenceFacts> GetFactsAsync(ExternalKey key, ReferenceTarget target, CancellationToken cancellationToken = default);

    Task AddAsync(ExternalReference reference, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="ExternalReference.PersistedVersion"/>.</summary>
    Task UpdateAsync(ExternalReference reference, CancellationToken cancellationToken = default);
}

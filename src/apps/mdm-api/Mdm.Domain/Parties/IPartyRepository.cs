namespace Mdm.Domain.Parties;

/// <summary>Puerto de persistencia del agregado Party. Solo ve las del tenant de la petición (ADR-0010).</summary>
public interface IPartyRepository
{
    Task<Party?> GetAsync(Guid id, CancellationToken cancellationToken = default);

    Task<PartyCatalogs> GetCatalogsAsync(CancellationToken cancellationToken = default);

    Task<bool> CodeExistsAsync(Code code, CancellationToken cancellationToken = default);

    /// <summary>¿Alguna Party del tenant, en cualquier estado, tiene o tuvo ese identificador?</summary>
    Task<bool> IdentifierExistsAsync(IdentifierKey key, CancellationToken cancellationToken = default);

    /// <summary>De las Parties indicadas, las que ese día tienen vigente el rol de empresa del grupo.</summary>
    Task<IReadOnlySet<Guid>> CurrentCompaniesAsync(IReadOnlyCollection<Guid> ids, DateOnly day, CancellationToken cancellationToken = default);

    /// <summary>La ubicación del tenant que usaría una sede ese día; nula si no existe.</summary>
    Task<SiteLocation?> FindLocationAsync(Guid id, DateOnly day, CancellationToken cancellationToken = default);

    /// <summary>¿Está activa esa unidad de negocio? Nulo si el catálogo no la tiene.</summary>
    Task<bool?> IsBusinessUnitActiveAsync(string code, CancellationToken cancellationToken = default);

    /// <summary>De esos códigos, los sistemas que tiene el catálogo del tenant.</summary>
    Task<IReadOnlyDictionary<string, AssignableSystem>> FindSystemsAsync(IReadOnlyCollection<string> codes, CancellationToken cancellationToken = default);

    Task AddAsync(Party party, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="Party.PersistedVersion"/>.</summary>
    Task UpdateAsync(Party party, CancellationToken cancellationToken = default);
}

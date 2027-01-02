namespace Mdm.Domain.Services;

/// <summary>Puerto de persistencia del servicio. Solo ve los del tenant de la petición (ADR-0010).</summary>
public interface IServiceRepository
{
    Task<Service?> GetAsync(Guid id, CancellationToken cancellationToken = default);

    /// <summary>
    /// Retiene los cambios de sus catálogos (códigos tributarios, categorías y unidades) desde antes de leerlos hasta guardar el servicio; otras
    /// escrituras de servicios siguen a la vez. Sin él, se podría elegir o publicar uno que se acaba de desactivar (INV-SRV-05, D-119, D-130).
    /// </summary>
    Task<IAsyncDisposable> HoldCatalogsAsync(CancellationToken cancellationToken = default);

    Task<ServiceCatalogs> GetCatalogsAsync(CancellationToken cancellationToken = default);

    /// <summary>Qué hay de esa empresa y esa unidad el día <c>On</c>; el estado de la empresa y de su rol solo se sabe si es hoy.</summary>
    Task<CompanyUnitFacts> GetCompanyUnitAsync(CompanyUnit target, (DateOnly On, DateOnly Today) when, CancellationToken cancellationToken = default);

    /// <summary>¿Algún servicio del tenant, en cualquier estado, usa ese código?</summary>
    Task<bool> CodeExistsAsync(ServiceCode code, CancellationToken cancellationToken = default);

    /// <summary>Guarda el servicio y los eventos de su alta.</summary>
    Task AddAsync(Service service, CancellationToken cancellationToken = default);

    /// <summary>Guarda con concurrencia optimista sobre <see cref="Service.PersistedVersion"/>, y añade al historial lo que pasó.</summary>
    Task UpdateAsync(Service service, CancellationToken cancellationToken = default);
}

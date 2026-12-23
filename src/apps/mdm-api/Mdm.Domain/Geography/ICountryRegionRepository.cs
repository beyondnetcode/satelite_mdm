namespace Mdm.Domain.Geography;

/// <summary>
/// Puerto de ESCRITURA de la configuración regional. Las lecturas (monedas, países, unidades) son del almacén de
/// lectura de la aplicación. No confirma: lo hace la unidad de trabajo de la petición.
/// </summary>
public interface ICountryRegionRepository
{
    /// <summary>Identificador del país con ese código ISO 3166-1 alfa-2 exacto, o <c>null</c> si MDM no lo tiene.</summary>
    Task<CountryId?> FindCountryAsync(string alpha2, CancellationToken cancellationToken = default);

    /// <summary>¿Están todas esas monedas en el catálogo, activas o no?</summary>
    Task<bool> CurrenciesExistAsync(IReadOnlyList<string> codes, CancellationToken cancellationToken = default);

    Task<CountryRegion?> GetAsync(CountryId countryId, CancellationToken cancellationToken = default);

    Task AddAsync(CountryRegion region, CancellationToken cancellationToken = default);

    /// <summary>Persiste el cambio con concurrencia optimista sobre <see cref="CountryRegion.PersistedVersion"/>.</summary>
    Task UpdateAsync(CountryRegion region, CancellationToken cancellationToken = default);
}

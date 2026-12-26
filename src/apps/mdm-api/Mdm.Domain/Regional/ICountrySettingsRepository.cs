namespace Mdm.Domain.Regional;

/// <summary>
/// Puerto de ESCRITURA de la configuración regional. Las lecturas (monedas, países, unidades) son del almacén de
/// lectura de la aplicación. No confirma: lo hace la unidad de trabajo de la petición.
/// </summary>
public interface ICountrySettingsRepository
{
    /// <summary>¿Están todas esas monedas en el catálogo, activas o no?</summary>
    Task<bool> CurrenciesExistAsync(IReadOnlyList<string> codes, CancellationToken cancellationToken = default);

    Task<CountrySettings?> GetAsync(CountryCode countryCode, CancellationToken cancellationToken = default);

    Task AddAsync(CountrySettings countrySettings, CancellationToken cancellationToken = default);

    /// <summary>Persiste el cambio con concurrencia optimista sobre <see cref="CountrySettings.PersistedVersion"/>.</summary>
    Task UpdateAsync(CountrySettings countrySettings, CancellationToken cancellationToken = default);
}

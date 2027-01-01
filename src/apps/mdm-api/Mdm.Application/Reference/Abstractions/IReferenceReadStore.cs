namespace Mdm.Application.Reference.Abstractions;

using Mdm.Application.Reference.DTOs;

/// <summary>
/// Puerto de LECTURA (CQRS) de los datos de referencia de la plataforma: monedas, configuración regional, países, unidades y categorías de servicio. Son los mismos para
/// todos los tenants (D-069). Los catálogos son cortos: se leen enteros, por código.
/// </summary>
public interface IReferenceReadStore
{
    Task<IReadOnlyList<CurrencyDto>> ListCurrenciesAsync(bool includeInactive, CancellationToken ct);

    Task<IReadOnlyList<CountrySettingsDto>> ListCountrySettingsAsync(CancellationToken ct);

    Task<CountrySettingsDto?> GetCountrySettingsAsync(string countryCode, CancellationToken ct);

    Task<IReadOnlyList<CountrySummaryDto>> ListCountriesAsync(CancellationToken ct);

    Task<CountryDto?> GetCountryAsync(string alpha2, DateOnly today, CancellationToken ct);

    Task<IReadOnlyList<UnitOfMeasureDto>> ListUnitsOfMeasureAsync(bool includeInactive, CancellationToken ct);

    /// <summary>Por su código exacto, activa o no; nula si no existe.</summary>
    Task<UnitOfMeasureDto?> GetUnitOfMeasureAsync(string code, CancellationToken ct);

    Task<IReadOnlyList<ServiceCategoryDto>> ListServiceCategoriesAsync(bool includeInactive, CancellationToken ct);

    /// <summary>Por su código exacto, activa o no; nula si no existe.</summary>
    Task<ServiceCategoryDto?> GetServiceCategoryAsync(string code, CancellationToken ct);
}

namespace Mdm.Application.Reference.Abstractions;

using Mdm.Application.Reference.DTOs;

/// <summary>
/// Puerto de LECTURA (CQRS) de los datos de referencia de la plataforma: monedas, configuración regional, países, unidades, categorías de servicio, códigos tributarios y perfiles de datos adicionales. Son los mismos para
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

    /// <summary>Tipos de afectación de un país o, sin país, de todos.</summary>
    Task<IReadOnlyList<TaxAffectationTypeDto>> ListTaxAffectationTypesAsync(CountryCatalogFilter filter, CancellationToken ct);

    /// <summary>Por su país y su código exactos, activo o no; nulo si no existe.</summary>
    Task<TaxAffectationTypeDto?> GetTaxAffectationTypeAsync(string countryCode, string code, CancellationToken ct);

    /// <summary>Códigos de detracción de un país o, sin país, de todos, con la tasa que rige el día <paramref name="today"/>.</summary>
    Task<IReadOnlyList<DetractionCodeDto>> ListDetractionCodesAsync(CountryCatalogFilter filter, DateOnly today, CancellationToken ct);

    /// <summary>Por su país y su código exactos, activo o no, con la tasa que rige ese día; nulo si no existe.</summary>
    Task<DetractionCodeDto?> GetDetractionCodeAsync((string CountryCode, string Code) key, DateOnly today, CancellationToken ct);

    Task<IReadOnlyList<AdditionalDataProfileDto>> ListAdditionalDataProfilesAsync(bool includeInactive, CancellationToken ct);
}

/// <summary>Qué códigos tributarios se listan; sin país, los de todos.</summary>
public sealed record CountryCatalogFilter(string? CountryCode, bool IncludeInactive);

using Mdm.Application.Reference.Abstractions;
using Mdm.Application.Reference.DTOs;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Datos de referencia vacíos para las pruebas sin SQL Server: solo interesa llegar hasta el caso de uso.</summary>
internal sealed class FakeReferenceReadStore : IReferenceReadStore
{
    public Task<IReadOnlyList<CurrencyDto>> ListCurrenciesAsync(bool includeInactive, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<CurrencyDto>>([]);

    public Task<IReadOnlyList<CountrySettingsDto>> ListCountrySettingsAsync(CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<CountrySettingsDto>>([]);

    public Task<CountrySettingsDto?> GetCountrySettingsAsync(string countryCode, CancellationToken ct) => Task.FromResult<CountrySettingsDto?>(null);

    public Task<IReadOnlyList<CountrySummaryDto>> ListCountriesAsync(CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<CountrySummaryDto>>([]);

    public Task<CountryDto?> GetCountryAsync(string alpha2, DateOnly today, CancellationToken ct) => Task.FromResult<CountryDto?>(null);

    public Task<IReadOnlyList<UnitOfMeasureDto>> ListUnitsOfMeasureAsync(bool includeInactive, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<UnitOfMeasureDto>>([]);

    public Task<UnitOfMeasureDto?> GetUnitOfMeasureAsync(string code, CancellationToken ct) => Task.FromResult<UnitOfMeasureDto?>(null);

    public Task<IReadOnlyList<ServiceCategoryDto>> ListServiceCategoriesAsync(bool includeInactive, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<ServiceCategoryDto>>([]);

    public Task<ServiceCategoryDto?> GetServiceCategoryAsync(string code, CancellationToken ct) => Task.FromResult<ServiceCategoryDto?>(null);

    public Task<IReadOnlyList<TaxAffectationTypeDto>> ListTaxAffectationTypesAsync(CountryCatalogFilter filter, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<TaxAffectationTypeDto>>([]);

    public Task<TaxAffectationTypeDto?> GetTaxAffectationTypeAsync(string countryCode, string code, CancellationToken ct) =>
        Task.FromResult<TaxAffectationTypeDto?>(null);

    public Task<DetractionCodeDto?> GetDetractionCodeAsync((string CountryCode, string Code) key, DateOnly today, CancellationToken ct) =>
        Task.FromResult<DetractionCodeDto?>(null);

    public Task<IReadOnlyList<DetractionCodeDto>> ListDetractionCodesAsync(CountryCatalogFilter filter, DateOnly today, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<DetractionCodeDto>>([]);

    public Task<IReadOnlyList<AdditionalDataProfileDto>> ListAdditionalDataProfilesAsync(bool includeInactive, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<AdditionalDataProfileDto>>([]);
}

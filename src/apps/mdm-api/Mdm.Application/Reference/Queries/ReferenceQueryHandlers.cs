namespace Mdm.Application.Reference.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using System.Globalization;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Reference.Abstractions;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.ServiceCategories;
using Mdm.Domain.Units;

internal sealed class ListCurrenciesQueryHandler(IReferenceReadStore store) : IQueryHandler<ListCurrenciesQuery, IReadOnlyList<CurrencyDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<CurrencyDto>>> Handle(ListCurrenciesQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<CurrencyDto>>.Success(await store.ListCurrenciesAsync(request.IncludeInactive, cancellationToken).ConfigureAwait(false));
}

internal sealed class ListCountrySettingsQueryHandler(IReferenceReadStore store) : IQueryHandler<ListCountrySettingsQuery, IReadOnlyList<CountrySettingsDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<CountrySettingsDto>>> Handle(ListCountrySettingsQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<CountrySettingsDto>>.Success(await store.ListCountrySettingsAsync(cancellationToken).ConfigureAwait(false));
}

internal sealed class GetCountrySettingsQueryHandler(IReferenceReadStore store) : IQueryHandler<GetCountrySettingsQuery, CountrySettingsDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<CountrySettingsDto>> Handle(GetCountrySettingsQuery request, CancellationToken cancellationToken)
    {
        var settings = await store.GetCountrySettingsAsync(request.CountryCode, cancellationToken).ConfigureAwait(false);
        return settings is null
            ? Result<CountrySettingsDto>.Failure(DomainErrors.Regional.SettingsNotFound)
            : Result<CountrySettingsDto>.Success(settings);
    }
}

internal sealed class ListUnitsOfMeasureQueryHandler(IReferenceReadStore store) : IQueryHandler<ListUnitsOfMeasureQuery, IReadOnlyList<UnitOfMeasureDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<UnitOfMeasureDto>>> Handle(ListUnitsOfMeasureQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<UnitOfMeasureDto>>.Success(await store.ListUnitsOfMeasureAsync(request.IncludeInactive, cancellationToken).ConfigureAwait(false));
}

internal sealed class GetUnitOfMeasureQueryHandler(IReferenceReadStore store) : IQueryHandler<GetUnitOfMeasureQuery, UnitOfMeasureDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<UnitOfMeasureDto>> Handle(GetUnitOfMeasureQuery request, CancellationToken cancellationToken)
    {
        var unit = await store.GetUnitOfMeasureAsync(request.Code, cancellationToken).ConfigureAwait(false);
        return unit is null ? Result<UnitOfMeasureDto>.Failure(UnitOfMeasureErrors.NotFound) : Result<UnitOfMeasureDto>.Success(unit);
    }
}

internal sealed class ListServiceCategoriesQueryHandler(IReferenceReadStore store) : IQueryHandler<ListServiceCategoriesQuery, IReadOnlyList<ServiceCategoryDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<ServiceCategoryDto>>> Handle(ListServiceCategoriesQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<ServiceCategoryDto>>.Success(await store.ListServiceCategoriesAsync(request.IncludeInactive, cancellationToken).ConfigureAwait(false));
}

internal sealed class GetServiceCategoryQueryHandler(IReferenceReadStore store) : IQueryHandler<GetServiceCategoryQuery, ServiceCategoryDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ServiceCategoryDto>> Handle(GetServiceCategoryQuery request, CancellationToken cancellationToken)
    {
        var category = await store.GetServiceCategoryAsync(request.Code, cancellationToken).ConfigureAwait(false);
        return category is null ? Result<ServiceCategoryDto>.Failure(ServiceCategoryErrors.NotFound) : Result<ServiceCategoryDto>.Success(category);
    }
}

internal sealed class GetCountryQueryHandler(IReferenceReadStore store, BusinessClock clock) : IQueryHandler<GetCountryQuery, CountryDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<CountryDto>> Handle(GetCountryQuery request, CancellationToken cancellationToken)
    {
        var country = await store.GetCountryAsync(request.Alpha2, clock.Today, cancellationToken).ConfigureAwait(false);
        return country is null
            ? Result<CountryDto>.Failure(DomainErrors.Geography.CountryNotFound)
            : Result<CountryDto>.Success(country);
    }
}

/// <summary>
/// Los países son unos 250 como mucho: se filtran aquí, sin tildes ni mayúsculas («peru» encuentra «Perú»), y así el
/// resultado no depende de la intercalación del motor.
/// </summary>
internal sealed class ListCountriesQueryHandler(IReferenceReadStore store) : IQueryHandler<ListCountriesQuery, IReadOnlyList<CountrySummaryDto>>
{
    private const CompareOptions Loose = CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<CountrySummaryDto>>> Handle(ListCountriesQuery request, CancellationToken cancellationToken)
    {
        var countries = await store.ListCountriesAsync(cancellationToken).ConfigureAwait(false);
        var term = string.IsNullOrWhiteSpace(request.Search) ? null : request.Search.Trim();
        return Result<IReadOnlyList<CountrySummaryDto>>.Success([.. countries
            .Where(c => request.Status is null || c.Status == request.Status)
            .Where(c => term is null || Matches(c, term))]);
    }

    private static bool Matches(CountrySummaryDto country, string term) =>
        new[] { country.Alpha2, country.Alpha3, country.NumericCode }.Any(code => string.Equals(code, term, StringComparison.OrdinalIgnoreCase))
        || new[] { country.OfficialName, country.EnglishName }.OfType<string>().Any(name => CultureInfo.InvariantCulture.CompareInfo.IndexOf(name, term, Loose) >= 0);
}

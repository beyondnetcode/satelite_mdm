namespace Mdm.Application.Reference.Queries;

using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Reference.DTOs;

/// <summary>RS-04.</summary>
public sealed record ListCurrenciesQuery(bool IncludeInactive = false) : IQuery<IReadOnlyList<CurrencyDto>>;

/// <summary>CO-01. <c>Status</c> es el literal del contrato; <c>Search</c>, un nombre o un código ISO.</summary>
public sealed record ListCountriesQuery(string? Status = null, string? Search = null) : IQuery<IReadOnlyList<CountrySummaryDto>>;

/// <summary>CO-03.</summary>
public sealed record GetCountryQuery(string Alpha2) : IQuery<CountryDto>;

/// <summary>RS-01.</summary>
public sealed record ListCountrySettingsQuery : IQuery<IReadOnlyList<CountrySettingsDto>>;

/// <summary>RS-02.</summary>
public sealed record GetCountrySettingsQuery(string CountryCode) : IQuery<CountrySettingsDto>;

/// <summary>SC-02.</summary>
public sealed record ListUnitsOfMeasureQuery(bool IncludeInactive = false) : IQuery<IReadOnlyList<UnitOfMeasureDto>>;

/// <summary>SC-11.</summary>
public sealed record GetUnitOfMeasureQuery(string Code) : IQuery<UnitOfMeasureDto>;

/// <summary>SC-01.</summary>
public sealed record ListServiceCategoriesQuery(bool IncludeInactive = false) : IQuery<IReadOnlyList<ServiceCategoryDto>>;

/// <summary>SC-06.</summary>
public sealed record GetServiceCategoryQuery(string Code) : IQuery<ServiceCategoryDto>;

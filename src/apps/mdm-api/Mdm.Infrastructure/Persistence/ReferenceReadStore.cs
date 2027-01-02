using Microsoft.EntityFrameworkCore;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Reference.Abstractions;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Regional;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Lecturas de los datos de la plataforma (D-069), sin rastreo y sin cargar agregados. No llevan filtro por tenant: son
/// las mismas filas para todos.
/// </summary>
internal sealed class ReferenceReadStore(MdmDbContext dbContext) : IReferenceReadStore
{
    public async Task<IReadOnlyList<CurrencyDto>> ListCurrenciesAsync(bool includeInactive, CancellationToken ct) =>
        await dbContext.Currencies.AsNoTracking()
            .Where(c => includeInactive || c.IsActive)
            .OrderBy(c => c.Code)
            .Select(c => new CurrencyDto(c.Code, c.NumericCode, c.Name, c.MinorUnits, c.IsActive, c.Version))
            .ToListAsync(ct)
            .ConfigureAwait(false);

    public async Task<IReadOnlyList<CountrySettingsDto>> ListCountrySettingsAsync(CancellationToken ct)
    {
        var rows = await Settings().OrderBy(s => s.CountryCode).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(ToSettings)];
    }

    public async Task<CountrySettingsDto?> GetCountrySettingsAsync(string countryCode, CancellationToken ct)
    {
        var row = await Settings().FirstOrDefaultAsync(s => s.CountryCode == countryCode, ct).ConfigureAwait(false);
        return row is null ? null : ToSettings(row);
    }

    public async Task<IReadOnlyList<CountrySummaryDto>> ListCountriesAsync(CancellationToken ct)
    {
        var rows = await dbContext.Countries.AsNoTracking().OrderBy(c => c.Alpha2).ToListAsync(ct).ConfigureAwait(false);
        var levels = await dbContext.CountryTerritorialLevels.AsNoTracking()
            .GroupBy(l => l.CountryId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Key, g => g.Count, ct)
            .ConfigureAwait(false);
        var versions = await dbContext.GeoPlaces.AsNoTracking().Where(p => p.ParentId == null).ToDictionaryAsync(p => p.Id, p => p.Version, ct).ConfigureAwait(false);
        return [.. rows.Select(c => ToSummary(c, levels.GetValueOrDefault(c.Id), versions[c.Id]))];
    }

    public async Task<CountryDto?> GetCountryAsync(string alpha2, DateOnly today, CancellationToken ct)
    {
        var country = await dbContext.Countries.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Alpha2 == alpha2, ct)
            .ConfigureAwait(false);
        if (country is null)
        {
            return null;
        }

        var schema = await dbContext.CountryTerritorialSchemas.AsNoTracking().Include(s => s.Levels)
            .FirstOrDefaultAsync(s => s.CountryId == country.Id, ct)
            .ConfigureAwait(false);
        var place = await new PlaceReadStore(dbContext).GetAsync(new PlaceLookup(country.Id, today, Full: true), ct).ConfigureAwait(false);
        return new CountryDto(ToSummary(country, schema?.Levels.Count ?? 0, place?.Node.Version ?? country.Version), country.ValidFrom, country.ValidTo, ToAudit(country))
        {
            Codes = place?.Codes ?? [],
            Schema = schema is null ? null : new CountrySchemaDto(schema.UsesPostalCode, schema.Version),
        };
    }

    public async Task<IReadOnlyList<UnitOfMeasureDto>> ListUnitsOfMeasureAsync(bool includeInactive, CancellationToken ct)
    {
        var rows = await dbContext.UnitsOfMeasure.AsNoTracking()
            .Include(u => u.TaxCodes)
            .Where(u => includeInactive || u.IsActive)
            .OrderBy(u => u.Code)
            .ToListAsync(ct)
            .ConfigureAwait(false);
        return [.. rows.Select(ToUnit)];
    }

    public async Task<UnitOfMeasureDto?> GetUnitOfMeasureAsync(string code, CancellationToken ct)
    {
        var row = await dbContext.UnitsOfMeasure.AsNoTracking().Include(u => u.TaxCodes).FirstOrDefaultAsync(u => u.Code == code, ct).ConfigureAwait(false);
        return row is null ? null : ToUnit(row);
    }

    public async Task<IReadOnlyList<ServiceCategoryDto>> ListServiceCategoriesAsync(bool includeInactive, CancellationToken ct)
    {
        var rows = await dbContext.ServiceCategories.AsNoTracking()
            .Where(c => includeInactive || c.IsActive)
            .OrderBy(c => c.Code)
            .ToListAsync(ct)
            .ConfigureAwait(false);
        return [.. rows.Select(ToCategory)];
    }

    public async Task<ServiceCategoryDto?> GetServiceCategoryAsync(string code, CancellationToken ct)
    {
        var row = await dbContext.ServiceCategories.AsNoTracking().FirstOrDefaultAsync(c => c.Code == code, ct).ConfigureAwait(false);
        return row is null ? null : ToCategory(row);
    }

    public async Task<IReadOnlyList<TaxAffectationTypeDto>> ListTaxAffectationTypesAsync(CountryCatalogFilter filter, CancellationToken ct)
    {
        var rows = await Listed(dbContext.TaxAffectationTypes, filter).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(ToAffectation)];
    }

    public async Task<TaxAffectationTypeDto?> GetTaxAffectationTypeAsync(string countryCode, string code, CancellationToken ct)
    {
        var row = await dbContext.TaxAffectationTypes.AsNoTracking()
            .FirstOrDefaultAsync(t => t.CountryCode == countryCode && t.Code == code, ct).ConfigureAwait(false);
        return row is null ? null : ToAffectation(row);
    }

    public async Task<DetractionCodeDto?> GetDetractionCodeAsync((string CountryCode, string Code) key, DateOnly today, CancellationToken ct)
    {
        var (countryCode, code) = key;
        var row = await dbContext.DetractionCodes.AsNoTracking().Include(d => d.Rates)
            .FirstOrDefaultAsync(d => d.CountryCode == countryCode && d.Code == code, ct).ConfigureAwait(false);
        return row is null ? null : ToDetraction(row, today);
    }

    public async Task<IReadOnlyList<DetractionCodeDto>> ListDetractionCodesAsync(CountryCatalogFilter filter, DateOnly today, CancellationToken ct)
    {
        var rows = await Listed(dbContext.DetractionCodes.Include(d => d.Rates), filter).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(d => ToDetraction(d, today))];
    }

    public async Task<IReadOnlyList<AdditionalDataProfileDto>> ListAdditionalDataProfilesAsync(bool includeInactive, CancellationToken ct) =>
        await dbContext.AdditionalDataProfiles.AsNoTracking()
            .Where(p => includeInactive || p.IsActive)
            .OrderBy(p => p.Code)
            .Select(p => new AdditionalDataProfileDto(p.Code, p.Name, p.Description, p.IsActive, p.Version))
            .ToListAsync(ct)
            .ConfigureAwait(false);

    private static IQueryable<T> Listed<T>(IQueryable<T> catalog, CountryCatalogFilter filter)
        where T : TaxCatalogRecord =>
        catalog.AsNoTracking()
            .Where(c => (filter.IncludeInactive || c.IsActive) && (filter.CountryCode == null || c.CountryCode == filter.CountryCode))
            .OrderBy(c => c.Code);

    private static TaxAffectationTypeDto ToAffectation(TaxAffectationTypeRecord row) =>
        new(row.Code, row.Name, row.CountryCode, row.OfficialCode, row.IsActive, row.Version)
        {
            Description = row.Description,
            Seeded = row.Seeded,
            FirstActivatedAt = row.FirstActivatedAt,
            FirstActivatedBy = row.FirstActivatedBy,
            VerifiedAt = row.IsVerified() ? row.VerifiedAt : null,
            VerifiedBy = row.IsVerified() ? row.VerifiedBy : null,
            CreatedAt = row.CreatedAt,
            CreatedBy = row.CreatedBy,
            UpdatedAt = row.UpdatedAt,
            UpdatedBy = row.UpdatedBy,
        };

    private static DetractionCodeDto ToDetraction(DetractionCodeRecord row, DateOnly today) =>
        new(row.Code, row.Name, row.CountryCode, row.OfficialCode, row.IsActive, row.Version)
        {
            Description = row.Description,
            Seeded = row.Seeded,
            FirstActivatedAt = row.FirstActivatedAt,
            FirstActivatedBy = row.FirstActivatedBy,
            VerifiedAt = row.IsVerified() ? row.VerifiedAt : null,
            VerifiedBy = row.IsVerified() ? row.VerifiedBy : null,
            CreatedAt = row.CreatedAt,
            CreatedBy = row.CreatedBy,
            UpdatedAt = row.UpdatedAt,
            UpdatedBy = row.UpdatedBy,
            RatePercent = row.Rates.Find(r => new Validity(r.ValidFrom, r.ValidTo).Includes(today))?.RatePercent,
            Rates = [.. row.Rates.OrderBy(r => r.ValidFrom).Select(r => new DetractionRateDto(r.RatePercent, r.ValidFrom, r.ValidTo))],
        };

    /// <summary>La versión es la de su lugar: con ella se desactiva o se le añade un código, y la ficha enseña también sus códigos.</summary>
    private static CountrySummaryDto ToSummary(CountryRecord row, int levelCount, long version) => new(
        row.Id, row.Alpha2, row.Alpha3, row.NumericCode, row.OfficialName, row.EnglishName, ReferenceNames.Of<PlaceStatus>(row.StatusId), version)
    {
        LevelCount = levelCount,
    };

    private IQueryable<CountrySettingsRecord> Settings() => dbContext.CountrySettings.AsNoTracking()
        .Include(s => s.Currencies)
        .Include(s => s.TimeZones)
        .AsSplitQuery();

    private static CountrySettingsDto ToSettings(CountrySettingsRecord row) => new(
        row.CountryCode,
        [.. row.Currencies.OrderBy(c => c.Position).Select(c => c.CurrencyCode)],
        [.. row.TimeZones.OrderBy(z => z.Position).Select(z => z.TimeZone)],
        row.FormatLocale,
        ReferenceNames.Of<MeasurementSystem>(row.MeasurementSystemId),
        row.WeekStart,
        ReferenceNames.Of<ClockCycle>(row.ClockCycleId),
        row.Version,
        ToAudit(row));

    private static UnitOfMeasureDto ToUnit(UnitOfMeasureRecord row) => new(
        row.Code,
        row.Name,
        row.Description,
        row.IsActive,
        row.Version,
        row.UnEce20Code,
        [.. row.TaxCodes.OrderBy(t => t.CountryCode, StringComparer.Ordinal).Select(t => new CountryTaxCodeDto(t.CountryCode, t.Code))],
        ReferenceNames.Of<UnitDimension>(row.DimensionId),
        ReferenceNames.Of<MeasurementSystem>(row.MeasurementSystemId),
        row.ReferenceUnEce20Code,
        row.Factor,
        new AuditDto(row.CreatedAt, row.CreatedBy, row.UpdatedAt, row.UpdatedBy));

    private static ServiceCategoryDto ToCategory(ServiceCategoryRecord row) =>
        new(row.Code, row.Name, row.Description, row.IsActive, row.Version, new AuditDto(row.CreatedAt, row.CreatedBy, row.UpdatedAt, row.UpdatedBy));

    private static AuditDto ToAudit(AuditedRecord row) => new(row.CreatedAt, row.CreatedBy, row.UpdatedAt, row.UpdatedBy);
}

using Microsoft.EntityFrameworkCore;
using Mdm.Application.Reference.Abstractions;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Regional;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Lecturas de los datos de la plataforma (D-069), sin rastreo y sin cargar agregados. No llevan filtro por tenant: son
/// las mismas filas para todos.
/// </summary>
internal sealed class ReferenceReadStore(MdmDbContext dbContext) : IReferenceReadStore
{
    /// <summary>Nombres de <c>PlaceStatus</c> en API-MDM-003, por <c>StatusId</c> (MD-MDM-003 §5.1).</summary>
    private static readonly string[] StatusNames = ["Active", "Inactive", "Historical"];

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
        return [.. rows.Select(ToSummary)];
    }

    public async Task<CountryDto?> GetCountryAsync(string alpha2, CancellationToken ct)
    {
        var country = await dbContext.Countries.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Alpha2 == alpha2, ct)
            .ConfigureAwait(false);
        return country is null
            ? null
            : new CountryDto(ToSummary(country), country.ValidFrom, country.ValidTo, ToAudit(country));
    }

    public async Task<IReadOnlyList<UnitOfMeasureDto>> ListUnitsOfMeasureAsync(bool includeInactive, CancellationToken ct)
    {
        var rows = await dbContext.UnitsOfMeasure.AsNoTracking()
            .Where(u => includeInactive || u.IsActive)
            .OrderBy(u => u.Code)
            .ToListAsync(ct)
            .ConfigureAwait(false);
        return [.. rows.Select(ToUnit)];
    }

    private static CountrySummaryDto ToSummary(CountryRecord row) => new(
        row.Id, row.Alpha2, row.Alpha3, row.NumericCode, row.OfficialName, row.EnglishName, StatusNames[row.StatusId - 1], row.Version);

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
        row.SunatCode,
        ReferenceNames.Of<UnitDimension>(row.DimensionId),
        ReferenceNames.Of<MeasurementSystem>(row.MeasurementSystemId),
        row.ReferenceUnEce20Code,
        row.Factor,
        new AuditDto(row.CreatedAt, row.CreatedBy, row.UpdatedAt, row.UpdatedBy));

    private static AuditDto ToAudit(AuditedRecord row) => new(row.CreatedAt, row.CreatedBy, row.UpdatedAt, row.UpdatedBy);
}

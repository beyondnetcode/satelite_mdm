using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Geography;
using Mdm.Infrastructure.Persistence.Records;
using Unimar.Shells.Net.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Repositorio de la configuración regional sobre <c>mdm_geo.CountryRegions</c> y sus dos listas. Lee rastreado y escribe
/// por diferencias; la versión esperada del <c>UPDATE</c> es la que tenía el agregado al leerse.
/// </summary>
internal sealed class CountryRegionRepository(MdmDbContext dbContext) : ICountryRegionRepository
{
    public async Task<CountryId?> FindCountryAsync(string alpha2, CancellationToken cancellationToken = default)
    {
        var id = await dbContext.Countries.AsNoTracking()
            .Where(c => c.Alpha2 == alpha2)
            .Select(c => (Guid?)c.Id)
            .FirstOrDefaultAsync(cancellationToken)
            .ConfigureAwait(false);
        return id is { } value ? CountryId.Load(value) : null;
    }

    public async Task<bool> CurrenciesExistAsync(IReadOnlyList<string> codes, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(codes);
        var found = await dbContext.Currencies.AsNoTracking()
            .CountAsync(c => codes.Contains(c.Code), cancellationToken)
            .ConfigureAwait(false);
        return found == codes.Count;
    }

    public async Task<CountryRegion?> GetAsync(CountryId countryId, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(countryId);
        var record = await FindAsync(countryId.GetValue(), cancellationToken).ConfigureAwait(false);
        return record is null ? null : CountryRegion.Load(ToSnapshot(record));
    }

    public Task AddAsync(CountryRegion region, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(region);
        cancellationToken.ThrowIfCancellationRequested();
        var record = new CountryRegionRecord { CountryId = region.CountryId.GetValue() };
        Apply(region, record);
        dbContext.CountryRegions.Add(record);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(CountryRegion region, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(region);
        var record = await FindAsync(region.CountryId.GetValue(), cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("El país ya no tiene configuración regional.");
        Apply(region, record);
        dbContext.Entry(record).Property(r => r.Version).OriginalValue = region.PersistedVersion;
    }

    private async Task<CountryRegionRecord?> FindAsync(Guid countryId, CancellationToken ct) =>
        dbContext.CountryRegions.Local.FirstOrDefault(r => r.CountryId == countryId)
        ?? await dbContext.CountryRegions
            .Include(r => r.Currencies)
            .Include(r => r.TimeZones)
            .AsSplitQuery()
            .FirstOrDefaultAsync(r => r.CountryId == countryId, ct)
            .ConfigureAwait(false);

    private static void Apply(CountryRegion region, CountryRegionRecord record)
    {
        var settings = region.Settings;
        record.FormatLocale = settings.FormatLocale;
        record.MeasurementSystemId = (byte)settings.MeasurementSystem.Id;
        record.WeekStart = (byte)settings.WeekStart;
        record.ClockCycleId = (byte)settings.ClockCycle.Id;
        record.Version = region.Version;
        AuditMapper.Apply(region.Audit.GetValue(), record);

        Arrange(record.Currencies, settings.CurrencyCodes, code => new() { CountryId = record.CountryId, CurrencyCode = code });
        Arrange(record.TimeZones, settings.TimeZones, zone => new() { CountryId = record.CountryId, TimeZone = zone });
    }

    /// <summary>Deja la lista con esos valores y en ese orden, conservando las filas que ya estaban.</summary>
    private static void Arrange<T>(List<T> rows, IReadOnlyList<string> values, Func<string, T> create)
        where T : class, IOrderedValueRecord
    {
        rows.RemoveAll(row => !values.Contains(row.Value, StringComparer.Ordinal));
        for (var i = 0; i < values.Count; i++)
        {
            var row = rows.Find(r => string.Equals(r.Value, values[i], StringComparison.Ordinal));
            if (row is null)
            {
                row = create(values[i]);
                rows.Add(row);
            }

            row.Position = (byte)i;
        }
    }

    private static CountryRegionSnapshot ToSnapshot(CountryRegionRecord record) => new(
        record.CountryId,
        new RegionalSettingsInput(
            [.. record.Currencies.OrderBy(c => c.Position).Select(c => c.CurrencyCode)],
            [.. record.TimeZones.OrderBy(z => z.Position).Select(z => z.TimeZone)],
            record.FormatLocale,
            ReferenceNames.Of<MeasurementSystem>(record.MeasurementSystemId),
            record.WeekStart,
            ReferenceNames.Of<ClockCycle>(record.ClockCycleId)),
        AuditMapper.ToProps(record),
        record.Version);
}

/// <summary>Literal del contrato de una enumeración guardada por su identificador.</summary>
internal static class ReferenceNames
{
    public static string Of<T>(byte id)
        where T : DomainEnumeration =>
        DomainEnumeration.FromValue<T>(id)?.Name
        ?? throw new InvalidOperationException($"Identificador {id} desconocido en {typeof(T).Name}.");

    public static string? Of<T>(byte? id)
        where T : DomainEnumeration =>
        id is { } value ? Of<T>(value) : null;
}

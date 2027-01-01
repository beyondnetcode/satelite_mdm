using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Regional;
using Mdm.Infrastructure.Persistence.Records;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Repositorio de la configuración regional sobre <c>mdm_regional.CountrySettings</c> y sus dos listas. Lee rastreado y escribe
/// por diferencias; la versión esperada del <c>UPDATE</c> es la que tenía el agregado al leerse.
/// </summary>
internal sealed class CountrySettingsRepository(MdmDbContext dbContext) : ICountrySettingsRepository
{
    public async Task<bool> CurrenciesExistAsync(IReadOnlyList<string> codes, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(codes);
        var found = await dbContext.Currencies.AsNoTracking()
            .CountAsync(c => c.IsActive && codes.Contains(c.Code), cancellationToken)
            .ConfigureAwait(false);
        return found == codes.Count;
    }

    public async Task<CountrySettings?> GetAsync(CountryCode countryCode, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(countryCode);
        var record = await FindAsync(countryCode.GetValue(), cancellationToken).ConfigureAwait(false);
        return record is null ? null : CountrySettings.Load(ToSnapshot(record));
    }

    public Task AddAsync(CountrySettings countrySettings, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(countrySettings);
        cancellationToken.ThrowIfCancellationRequested();
        var record = new CountrySettingsRecord { CountryCode = countrySettings.CountryCode.GetValue() };
        Apply(countrySettings, record);
        dbContext.CountrySettings.Add(record);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(CountrySettings countrySettings, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(countrySettings);
        var record = await FindAsync(countrySettings.CountryCode.GetValue(), cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("El país ya no tiene configuración regional.");
        Apply(countrySettings, record);
        dbContext.Entry(record).Property(r => r.Version).OriginalValue = countrySettings.PersistedVersion;
    }

    private async Task<CountrySettingsRecord?> FindAsync(string countryCode, CancellationToken ct) =>
        dbContext.CountrySettings.Local.FirstOrDefault(r => string.Equals(r.CountryCode, countryCode, StringComparison.Ordinal))
        ?? await dbContext.CountrySettings
            .Include(r => r.Currencies)
            .Include(r => r.TimeZones)
            .AsSplitQuery()
            .FirstOrDefaultAsync(r => r.CountryCode == countryCode, ct)
            .ConfigureAwait(false);

    private static void Apply(CountrySettings countrySettings, CountrySettingsRecord record)
    {
        var settings = countrySettings.Settings;
        record.FormatLocale = settings.FormatLocale;
        record.MeasurementSystemId = (byte)settings.MeasurementSystem.Id;
        record.WeekStart = (byte)settings.WeekStart;
        record.ClockCycleId = (byte)settings.ClockCycle.Id;
        record.Version = countrySettings.Version;
        AuditMapper.Apply(countrySettings.Audit.GetValue(), record);

        Arrange(record.Currencies, settings.CurrencyCodes, code => new() { CountryCode = record.CountryCode, CurrencyCode = code });
        Arrange(record.TimeZones, settings.TimeZones, zone => new() { CountryCode = record.CountryCode, TimeZone = zone });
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

    private static CountrySettingsSnapshot ToSnapshot(CountrySettingsRecord record) => new(
        record.CountryCode,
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

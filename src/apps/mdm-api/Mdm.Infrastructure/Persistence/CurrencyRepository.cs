using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Regional;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de monedas sobre <c>mdm_regional.Currencies</c>. Lee rastreado, escribe por diferencias y confirma con la unidad de trabajo.</summary>
internal sealed class CurrencyRepository(MdmDbContext dbContext) : ICurrencyRepository
{
    public async Task<Currency?> GetAsync(string code, CancellationToken cancellationToken = default)
    {
        var row = await FindAsync(code, cancellationToken).ConfigureAwait(false);
        return row is null ? null : Currency.Load(ToSnapshot(row));
    }

    public Task<bool> IsNumericCodeTakenAsync(string numericCode, string exceptCode, CancellationToken cancellationToken = default) =>
        dbContext.Currencies.AsNoTracking().AnyAsync(c => c.NumericCode == numericCode && c.Code != exceptCode, cancellationToken);

    public Task<bool> IsInUseAsync(string code, CancellationToken cancellationToken = default) =>
        dbContext.CountrySettings.AsNoTracking().AnyAsync(s => s.Currencies.Any(c => c.CurrencyCode == code), cancellationToken);

    public Task AddAsync(Currency currency, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(currency);
        cancellationToken.ThrowIfCancellationRequested();
        var row = new CurrencyRecord { Id = currency.CurrencyId, Code = currency.Code.GetValue() };
        Apply(currency, row);
        dbContext.Currencies.Add(row);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(Currency currency, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(currency);
        var row = await FindAsync(currency.Code.GetValue(), cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("La moneda ya no existe en el catálogo.");
        Apply(currency, row);
        dbContext.Entry(row).Property(c => c.Version).OriginalValue = currency.PersistedVersion;
    }

    private async Task<CurrencyRecord?> FindAsync(string code, CancellationToken ct) =>
        dbContext.Currencies.Local.FirstOrDefault(c => string.Equals(c.Code, code, StringComparison.Ordinal))
        ?? await dbContext.Currencies.FirstOrDefaultAsync(c => c.Code == code, ct).ConfigureAwait(false);

    private static void Apply(Currency currency, CurrencyRecord row)
    {
        row.NumericCode = currency.NumericCode.GetValue();
        row.Name = currency.Name.GetValue();
        row.MinorUnits = (byte)currency.MinorUnits.GetValue();
        row.IsActive = currency.Status == CurrencyStatus.Active;
        row.Version = currency.Version;
        AuditMapper.Apply(currency.Audit.GetValue(), row);
    }

    private static CurrencySnapshot ToSnapshot(CurrencyRecord row) => new(
        row.Id, row.Code, new CurrencyData(row.NumericCode, row.Name, row.MinorUnits), row.IsActive ? CurrencyStatus.Active : CurrencyStatus.Inactive)
    {
        Audit = AuditMapper.ToProps(row),
        Version = row.Version,
    };
}

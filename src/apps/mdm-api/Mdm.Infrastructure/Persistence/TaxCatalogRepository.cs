using BeyondNetCode.Shell.Ddd.ValueObjects.Audit;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Kernel;
using Mdm.Domain.TaxCatalogs;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Repositorio de <c>mdm.TaxAffectationTypes</c> y de <c>mdm.DetractionCodes</c> con sus tramos. Lee rastreado, escribe por diferencias y confirma
/// con la unidad de trabajo. Ni <c>Seeded</c> ni la descripción se tocan: contrastar un código no cambia de dónde vino (G-807).
/// </summary>
internal sealed class TaxCatalogRepository(MdmDbContext dbContext) : ITaxCatalogRepository
{
    public async Task<IAsyncDisposable> LockAsync(CancellationToken cancellationToken = default) =>
        await SessionLock.WaitAsync(dbContext, SessionLock.ServiceCatalogs, cancellationToken).ConfigureAwait(false);

    public async Task<TaxCatalogEntry?> GetAsync(TaxCatalogKey key, CancellationToken cancellationToken = default)
    {
        var row = await FindAsync(key, cancellationToken).ConfigureAwait(false);
        return row is null ? null : TaxCatalogEntry.Load(ToSnapshot(key, row));
    }

    public Task<bool> OfficialCodeExistsAsync(TaxCatalogEntry entry, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(entry);
        var (country, official) = (entry.Key.CountryCode, entry.OfficialCode.GetValue());
        return RowsOf(entry.Key.Kind).AsNoTracking().AnyAsync(c => c.CountryCode == country && c.OfficialCode == official, cancellationToken);
    }

    public Task AddAsync(TaxCatalogEntry entry, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(entry);
        cancellationToken.ThrowIfCancellationRequested();
        TaxCatalogRecord row = entry.Key.Kind == TaxCatalogKind.DetractionCode ? new DetractionCodeRecord() : new TaxAffectationTypeRecord();
        var audit = entry.Audit.GetValue();
        row.Code = entry.Key.Code;
        row.CountryCode = entry.Key.CountryCode;
        row.OfficialCode = entry.OfficialCode.GetValue();
        row.CreatedAt = Instants.ToOffset(audit.CreatedAt);
        row.CreatedBy = audit.CreatedBy;
        Apply(entry, row);
        dbContext.Add(row);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(TaxCatalogEntry entry, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(entry);
        var row = await FindAsync(entry.Key, cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("El código ya no existe en el catálogo.");
        Apply(entry, row);
        row.UpdatedAt = Instants.ToOffset(entry.Audit.GetValue().UpdatedAt);
        row.UpdatedBy = entry.Audit.GetValue().UpdatedBy;
        dbContext.Entry(row).Property(c => c.Version).OriginalValue = entry.PersistedVersion;
    }

    private IQueryable<TaxCatalogRecord> RowsOf(TaxCatalogKind kind) =>
        kind == TaxCatalogKind.DetractionCode ? dbContext.DetractionCodes.Include(d => d.Rates) : dbContext.TaxAffectationTypes;

    private Task<TaxCatalogRecord?> FindAsync(TaxCatalogKey key, CancellationToken ct) =>
        RowsOf(key.Kind).FirstOrDefaultAsync(c => c.CountryCode == key.CountryCode && c.Code == key.Code, ct);

    private void Apply(TaxCatalogEntry entry, TaxCatalogRecord row)
    {
        row.Name = entry.Name.GetValue();
        row.IsActive = entry.Status == TaxCatalogStatus.Active;
        row.Version = entry.Version;
        row.FirstActivatedAt = entry.FirstActivation?.At;
        row.FirstActivatedBy = entry.FirstActivation?.By;
        row.VerifiedAt = entry.Verification?.At;
        row.VerifiedBy = entry.Verification?.By;
        row.VerifiedVersion = entry.Verification is null ? null : entry.Version;
        if (row is DetractionCodeRecord detraction)
        {
            ApplyRates(entry.Rates, detraction);
        }
    }

    /// <summary>Un tramo se reconoce por su inicio, que es su clave. La clave foránea no borra en cascada: el que sobra se borra aquí.</summary>
    private void ApplyRates(IReadOnlyList<DetractionRate> rates, DetractionCodeRecord row)
    {
        dbContext.RemoveRange(row.Rates.Where(r => !rates.Any(kept => kept.Validity.From == r.ValidFrom)).ToList());
        foreach (var rate in rates)
        {
            var saved = row.Rates.Find(r => r.ValidFrom == rate.Validity.From);
            if (saved is null)
            {
                saved = new DetractionRateRecord { DetractionCode = row.Code, ValidFrom = rate.Validity.From };
                row.Rates.Add(saved);
            }

            saved.ValidTo = rate.Validity.To;
            saved.RatePercent = rate.RatePercent;
        }
    }

    private static TaxCatalogSnapshot ToSnapshot(TaxCatalogKey key, TaxCatalogRecord row) => new(key, row.OfficialCode, row.Name)
    {
        Status = TaxCatalogStatus.Of(row.IsActive),
        // La carga inicial no dice quién creó la fila ni cuándo; por eso tampoco se escribe al cambiarla.
        Audit = new AuditProps { CreatedBy = row.CreatedBy ?? string.Empty, CreatedAt = Instants.ToUtcDateTime(row.CreatedAt ?? DateTimeOffset.UnixEpoch), TimeSpan = string.Empty },
        Version = row.Version,
        FirstActivation = row.FirstActivatedAt is { } at ? new FirstTaxActivation(at, row.FirstActivatedBy) : null,
        Verification = row.IsVerified() ? new TaxVerification(row.VerifiedAt!.Value, row.VerifiedBy!) : null,
        Rates = row is DetractionCodeRecord detraction
            ? [.. detraction.Rates.Select(r => new DetractionRate(r.RatePercent, new Validity(r.ValidFrom, r.ValidTo)))]
            : [],
    };
}

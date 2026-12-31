using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de los lotes de importación. Lee rastreado y confirma con la unidad de trabajo del alcance.</summary>
internal sealed class GeoImportRepository(MdmDbContext dbContext, TimeProvider clock) : IGeoImportRepository
{
    private static readonly byte Failed = (byte)ImportStatus.Failed.Id;
    private static readonly byte Rejected = (byte)ImportStatus.Rejected.Id;

    public Task<bool> SourceExistsAsync(string sourceCode, CancellationToken ct) =>
        dbContext.SourceLicenses.AsNoTracking().AnyAsync(s => s.Code == sourceCode, ct);

    public Task<bool> FileExistsAsync(string sourceCode, byte[] sha256, CancellationToken ct) => dbContext.ImportBatches.AsNoTracking()
        .AnyAsync(b => b.Source.Code == sourceCode && b.FileSha256 == sha256 && b.StatusId != Failed && b.StatusId != Rejected, ct);

    public async Task AddAsync(NewGeoImport import, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(import);
        var now = clock.GetUtcNow();
        dbContext.ImportBatches.Add(new ImportBatchRecord
        {
            Id = import.Id,
            SourceLicenseId = await dbContext.SourceLicenses.Where(s => s.Code == import.SourceCode).Select(s => s.Id).SingleAsync(ct).ConfigureAwait(false),
            SourceVersion = import.SourceVersion,
            DataCutoffDate = import.DataCutoffDate,
            FormatId = (byte)import.Format.Id,
            CountryCode = import.CountryCode,
            FileName = import.File.Name,
            FileSha256 = import.File.Sha256,
            FileSizeBytes = import.File.Content.Length,
            StatusId = (byte)ImportStatus.Received.Id,
            UploadedAt = now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMillisecond)),
            UploadedBy = import.UploadedBy,
            Version = 1,
        });
        dbContext.ImportFiles.Add(new ImportFileRecord { ImportId = import.Id, Content = import.File.Content });
    }

    public async Task<GeoImport?> GetAsync(Guid id, CancellationToken ct)
    {
        var row = await dbContext.ImportBatches.FirstOrDefaultAsync(b => b.Id == id, ct).ConfigureAwait(false);
        return row is null ? null : GeoImport.Load(ToState(row));
    }

    private static GeoImportState ToState(ImportBatchRecord row) => new(row.Id, DomainEnumeration.FromValue<ImportStatus>(row.StatusId)!, row.UploadedBy, row.Version)
    {
        PendingDecisions = row.PendingDecisionCount,
        Resolution = row.DecidedBy is null ? null : new ImportResolution(row.DecidedBy, row.DecidedAt!.Value, row.DecisionReason),
    };

    public async Task UpdateAsync(GeoImport import, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(import);
        var row = await dbContext.ImportBatches.FirstOrDefaultAsync(b => b.Id == import.ImportId, ct).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("El lote ya no existe en el maestro.");
        var state = import.State;
        row.StatusId = (byte)state.Status.Id;
        row.PendingDecisionCount = state.PendingDecisions;
        row.DecidedAt = state.Resolution?.DecidedAt;
        row.DecidedBy = state.Resolution?.DecidedBy;
        row.DecisionReason = state.Resolution?.Reason;
        row.Version = state.Version;
        dbContext.Entry(row).Property(b => b.Version).OriginalValue = import.PersistedVersion;
    }

    public async Task<int?> DecideAsync(DiffDecisionBatch batch, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(batch);
        var decisions = batch.Decisions.ToDictionary(d => d.DiffId, d => (byte)d.Decision.Id);
        var ids = decisions.Keys.ToArray();
        var rows = await dbContext.ImportDiffs.Where(d => d.ImportId == batch.ImportId && ids.Contains(d.Id)).ToListAsync(ct).ConfigureAwait(false);
        if (rows.Count != ids.Length)
        {
            return null;
        }

        var resolved = rows.Count(d => d.RequiresDecision && d.DecisionId is null);
        foreach (var row in rows)
        {
            (row.DecisionId, row.DecidedBy) = (decisions[row.Id], batch.DecidedBy);
        }

        return resolved;
    }

    public async Task<bool> IsStaleAsync(Guid importId, CancellationToken ct)
    {
        var (exclude, added) = ((byte)DiffDecision.Exclude.Id, (byte)DiffKind.Added.Id);
        var diffs = dbContext.ImportDiffs.AsNoTracking().Where(d => d.ImportId == importId && (d.DecisionId == null || d.DecisionId != exclude));
        return await diffs.AnyAsync(d => dbContext.GeoPlaces.Any(p => p.Id == d.TargetPlaceId && p.Version != d.BaselineVersion), ct).ConfigureAwait(false)
            || await diffs.AnyAsync(d => d.KindId == added && dbContext.OfficialCodes.Any(c => c.Scheme.Code == UnLocode.Scheme && c.Value == d.CodeValue), ct).ConfigureAwait(false);
    }
}

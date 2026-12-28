using System.Text.Json;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Imports.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lectura de los lotes de importación y sus diferencias, sin rastreo.</summary>
internal sealed class GeoImportReadStore(MdmDbContext dbContext) : IGeoImportReadStore
{
    public async Task<StorePage<GeoImportDto, PlacePosition>> ListAsync(GeoImportFilter filter, StoreSlice<PlacePosition> slice, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(slice);
        var (source, status) = (filter.SourceCode, (byte?)filter.Status?.Id);
        var query = dbContext.ImportBatches.AsNoTracking().Where(b => (source == null || b.Source.Code == source) && (status == null || b.StatusId == status));
        if (slice.After is { } after)
        {
            query = query.Where(KeysetPaging.Beyond<ImportBatchRecord, DateTimeOffset>(b => b.UploadedAt, (after.Key, after.Id), descending: true));
        }

        var rows = await query.Include(b => b.Source).OrderByDescending(b => b.UploadedAt).ThenBy(b => b.Id).Take(slice.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(slice.Take).ToList();
        var last = rows.Count > slice.Take ? new PlacePosition(PartySortKeys.Of(page[^1].UploadedAt), page[^1].Id) : null;
        return new StorePage<GeoImportDto, PlacePosition>([.. page.Select(ToDto)], last);
    }

    public async Task<GeoImportDto?> GetAsync(Guid id, CancellationToken ct)
    {
        var row = await dbContext.ImportBatches.AsNoTracking().Include(b => b.Source).FirstOrDefaultAsync(b => b.Id == id, ct).ConfigureAwait(false);
        return row is null ? null : ToDto(row);
    }

    public async Task<StorePage<ImportDiffDto, DiffPosition>> ListDiffsAsync(ImportDiffFilter filter, StoreSlice<DiffPosition> slice, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(slice);
        var query = Filter(filter);
        if (slice.After is { Id: { } id } after)
        {
            var line = after.LineNumber;
            query = query.Where(d => d.LineNumber > line || (d.LineNumber == line && d.Id.CompareTo(id) > 0));
        }

        var rows = await query.OrderBy(d => d.LineNumber).ThenBy(d => d.Id).Take(slice.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(slice.Take).ToList();
        var last = rows.Count > slice.Take ? new DiffPosition(page[^1].LineNumber, page[^1].Id) : null;
        return new StorePage<ImportDiffDto, DiffPosition>([.. page.Select(ToDto)], last);
    }

    private IQueryable<ImportDiffRecord> Filter(ImportDiffFilter filter)
    {
        var query = dbContext.ImportDiffs.AsNoTracking().Where(d => d.ImportId == filter.ImportId);
        if (filter.Kind is { } kind)
        {
            query = query.Where(d => d.KindId == (byte)kind.Id);
        }

        if (filter.Decision is { } decision)
        {
            query = query.Where(d => d.DecisionId == (byte)decision.Id);
        }

        if (filter.ApplyStatus is { } status)
        {
            query = query.Where(d => d.ApplyStatusId == (byte)status.Id);
        }

        return filter.RequiresDecision is { } requires ? query.Where(d => d.RequiresDecision == requires) : query;
    }

    private static GeoImportDto ToDto(ImportBatchRecord row) => new(
        row.Id, row.Source.Code, row.SourceVersion, row.DataCutoffDate, ReferenceNames.Of<ImportFormat>(row.FormatId))
    {
        CountryCode = row.CountryCode,
        FileName = row.FileName,
        FileSha256 = Convert.ToHexStringLower(row.FileSha256),
        FileSizeBytes = row.FileSizeBytes,
        Status = ReferenceNames.Of<ImportStatus>(row.StatusId),
        Counts = new ImportCountsDto(
            row.AddedCount, row.ChangedCount, row.RemovedCount, row.SuccessionCount, row.ErrorCount, row.PendingDecisionCount, row.AppliedCount, row.FailedCount),
        UploadedAt = row.UploadedAt,
        UploadedBy = row.UploadedBy,
        DecidedAt = row.DecidedAt,
        DecidedBy = row.DecidedBy,
        DecisionReason = row.DecisionReason,
        FailureReason = row.FailureReason,
        Version = row.Version,
    };

    private static ImportDiffDto ToDto(ImportDiffRecord row) => new(row.Id, row.LineNumber, ReferenceNames.Of<DiffKind>(row.KindId))
    {
        TargetPlaceId = row.TargetPlaceId,
        SchemeCode = row.CodeValue is null ? null : UnLocode.Scheme,
        CodeValue = row.CodeValue,
        Before = ToJson(row.Before),
        After = ToJson(row.After),
        RequiresDecision = row.RequiresDecision,
        Decision = ReferenceNames.Of<DiffDecision>(row.DecisionId),
        DecidedBy = row.DecidedBy,
        ApplyStatus = ReferenceNames.Of<DiffApplyStatus>(row.ApplyStatusId),
        ApplyError = row.ApplyError,
    };

    private static JsonElement? ToJson(string? json) => json is null ? null : JsonElement.Parse(json);
}

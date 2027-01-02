using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Imports;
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
    private static readonly byte Approved = (byte)ImportStatus.Approved.Id;
    private static readonly byte Applied = (byte)ImportStatus.Applied.Id;
    private static readonly byte Trade = (byte)PlaceType.TradeLocation.Id;
    private static readonly byte AppliedWithErrors = (byte)ImportStatus.AppliedWithErrors.Id;

    public Task<bool> SourceExistsAsync(string sourceCode, CancellationToken ct) =>
        dbContext.SourceLicenses.AsNoTracking().AnyAsync(s => s.Code == sourceCode, ct);

    public async Task<IReadOnlyList<EarlierImport>> ListEarlierAsync(string sourceCode, byte[] sha256, CancellationToken ct) => await dbContext.ImportBatches.AsNoTracking()
        .Where(b => b.Source.Code == sourceCode && b.StatusId != Failed && b.StatusId != Rejected)
        .Select(b => new EarlierImport(b.Id, b.FileSha256 == sha256, b.StatusId == Applied || b.StatusId == AppliedWithErrors)
        {
            IsApproved = b.StatusId >= Approved,
            DataCutoffDate = b.DataCutoffDate,
            CountryCode = b.CountryCode,
            UploadedAt = b.UploadedAt,
        })
        .ToListAsync(ct).ConfigureAwait(false);

    public async Task<IReadOnlyDictionary<Guid, IReadOnlyList<UnloadedLine>>> ListUnloadedLinesAsync(IReadOnlyCollection<Guid> importIds, CancellationToken ct)
    {
        // Una baja que falló no tiene línea, así que no vuelve: un archivo repetido no propone bajas.
        var (error, failed) = ((byte)DiffKind.Error.Id, (byte)DiffApplyStatus.Failed.Id);
        var rows = await dbContext.ImportDiffs.AsNoTracking().Where(d => importIds.Contains(d.ImportId) && (d.KindId == error || d.ApplyStatusId == failed))
            .Select(d => new { d.ImportId, d.LineNumber, d.CodeValue, IsFailure = d.ApplyStatusId == failed }).ToListAsync(ct).ConfigureAwait(false);

        // El aviso de un país no lleva código. Su texto no sirve para reconocerlo: cambió de una versión a otra. Las líneas con código ilegible tampoco
        // llevan código, pero no se confunden: siguen sin país y no caen entre las de ninguno. Si el lector llega a admitir más formas de código, revisa esto.
        return rows.GroupBy(d => d.ImportId).ToDictionary(
            g => g.Key, IReadOnlyList<UnloadedLine> (g) => [.. g.Select(d => new UnloadedLine(d.LineNumber, IsWholeCountry: d.CodeValue is null) { IsFailure = d.IsFailure })]);
    }

    public async Task<IReadOnlySet<string>> ListActiveCountriesAsync(CancellationToken ct)
    {
        var active = (byte)PlaceStatus.Active.Id;
        return await dbContext.Countries.AsNoTracking().Where(c => c.StatusId == active).Select(c => c.Alpha2).ToHashSetAsync(StringComparer.Ordinal, ct).ConfigureAwait(false);
    }

    public Task<IReadOnlyDictionary<string, KnownPort>> ListPortsAsync(IReadOnlyCollection<string> codes, CancellationToken ct) =>
        KnownPortsAsync(dbContext.GeoPlaces.Where(p => codes.Contains(p.PathSegment)), ct);

    /// <summary>Los de un país, o todos.</summary>
    public Task<IReadOnlyDictionary<string, KnownPort>> ListPortsAsync(string? country, CancellationToken ct) =>
        KnownPortsAsync(dbContext.GeoPlaces.Where(p => country == null || p.PathSegment.StartsWith(country)), ct);

    private async Task<IReadOnlyDictionary<string, KnownPort>> KnownPortsAsync(IQueryable<GeoPlaceRecord> places, CancellationToken ct)
    {
        var (active, plain) = ((byte)PlaceStatus.Active.Id, (byte)PlaceNameKind.Transliterated.Id);

        // Con un campo estático, EF escribe el tipo como constante; con un parámetro, SQL Server no usaría el índice filtrado de los puertos.
        var rows = await places.AsNoTracking().Where(p => p.TypeId == Trade)
            .Select(p => new
            {
                Place = p,
                Functions = p.Functions.Select(f => f.FunctionCode).ToList(),
                Plain = p.Names.Where(n => n.KindId == plain && n.ValidTo == null).Select(n => n.Name).FirstOrDefault(),
                IsParentActive = dbContext.GeoPlaces.Any(c => c.Id == p.ParentId && c.StatusId == active),
            })
            .AsSplitQuery()
            .ToListAsync(ct).ConfigureAwait(false);
        return rows.ToDictionary(
            r => r.Place.PathSegment,
            r => new KnownPort(
                r.Place.Id,
                r.Place.Version,
                new PublishedPort(
                    r.Place.PathSegment, r.Place.OfficialName, string.Concat(r.Functions.Order(StringComparer.Ordinal)), ReferenceNames.Of<UneceStatus>(r.Place.UneceStatusId))
                {
                    PlainName = r.Plain,
                    StatusDate = r.Place.UneceStatusDate,
                    Iata = r.Place.IataCode,
                    Latitude = r.Place.Latitude,
                    Longitude = r.Place.Longitude,
                },
                r.Place.StatusId == active,
                r.Place.TradeOriginId == (byte)TradeOrigin.Manual.Id)
            {
                IsParentActive = r.IsParentActive,
            },
            StringComparer.Ordinal);
    }

    public async Task AddAsync(GeoImport import, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(import);
        var upload = import.Submitted ?? throw new ArgumentException("El lote ya existe: solo se da de alta uno recién subido.", nameof(import));
        var state = import.State;
        var now = clock.GetUtcNow();
        dbContext.ImportBatches.Add(new ImportBatchRecord
        {
            Id = state.Id,
            SourceLicenseId = await dbContext.SourceLicenses.Where(s => s.Code == upload.SourceCode).Select(s => s.Id).SingleAsync(ct).ConfigureAwait(false),
            SourceVersion = upload.SourceVersion,
            DataCutoffDate = upload.DataCutoffDate,
            FormatId = (byte)upload.Format.Id,
            CountryCode = upload.CountryCode,
            FileName = upload.File.Name,
            FileSha256 = upload.File.Sha256,
            FileSizeBytes = upload.File.Content.Length,
            StatusId = (byte)state.Status.Id,
            UploadedAt = now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMillisecond)),
            UploadedBy = state.UploadedBy,
            Version = state.Version,
        });
        dbContext.ImportFiles.Add(new ImportFileRecord { ImportId = state.Id, Content = upload.File.Content });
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
        FailureReason = row.FailureReason,
        AppliedCount = row.AppliedCount,
        FailedCount = row.FailedCount,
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
        (row.FailureReason, row.AppliedCount, row.FailedCount) = (state.FailureReason, state.AppliedCount, state.FailedCount);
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
            || await diffs.AnyAsync(d => d.KindId == added && dbContext.OfficialCodes.Any(c => c.Scheme.Code == UnLocode.Scheme && c.Value == d.CodeValue), ct).ConfigureAwait(false)
            || await IsSupersededAsync(importId, diffs, ct).ConfigureAwait(false);
    }

    private async Task<bool> IsSupersededAsync(Guid importId, IQueryable<ImportDiffRecord> diffs, CancellationToken ct)
    {
        // Un error no se aplica: no cuenta su país.
        var error = (byte)DiffKind.Error.Id;
        var countries = await diffs.Where(d => d.KindId != error && d.CodeValue != null).Select(d => d.CodeValue!.Substring(0, 2)).Distinct().ToListAsync(ct).ConfigureAwait(false);
        var upload = await dbContext.ImportBatches.AsNoTracking().Where(b => b.Id == importId).Select(b => new { b.Source.Code, b.FileSha256 }).SingleAsync(ct).ConfigureAwait(false);
        var earlier = await ListEarlierAsync(upload.Code, upload.FileSha256, ct).ConfigureAwait(false);
        return countries.Exists(c => RepeatedFile.IsSuperseded(c, earlier));
    }
}

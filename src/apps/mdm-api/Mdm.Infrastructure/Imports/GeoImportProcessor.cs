using System.Text.Json;
using Mdm.Application.Common;
using Mdm.Application.Geography.Imports;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Imports;

/// <summary>
/// El trabajo lento de una importación, fuera de la petición: calcula las diferencias de un archivo recibido y aplica las de un lote aprobado.
/// Cada paso se puede cortar y repetir: el cálculo empieza de nuevo, y la aplicación sigue por las diferencias que quedan pendientes. Solo
/// trabaja la réplica que tiene el <see cref="SessionLock"/>.
/// </summary>
public sealed partial class GeoImportProcessor(IServiceScopeFactory scopes, TimeProvider clock, ILogger<GeoImportProcessor> logger)
{
    private const int DiffChunk = 1000;
    private const int ApplyChunk = 500;
    private const string NotSaved = "No se pudieron guardar las diferencias. Vuelve a subir el archivo.";
    private const string NotApplied = "MDM rechazó este cambio al guardarlo.";

    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static readonly byte[] Unfinished =
        [.. new[] { ImportStatus.Received, ImportStatus.Parsing, ImportStatus.Approved, ImportStatus.Applying }.Select(s => (byte)s.Id)];

    /// <summary>Avanza el lote más antiguo que tenga trabajo; falso si no hay ninguno o lo lleva otra réplica.</summary>
    public async Task<bool> ProcessNextAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        context.EnablePlatformWrites();
        await using var turn = await SessionLock.TryAcquireAsync(context, SessionLock.Imports, ct).ConfigureAwait(false);
        if (turn is null)
        {
            return false;
        }

        var next = await context.ImportBatches.AsNoTracking().Where(b => Unfinished.Contains(b.StatusId))
            .OrderBy(b => b.UploadedAt).Select(b => new { b.Id, b.StatusId }).FirstOrDefaultAsync(ct).ConfigureAwait(false);
        if (next is null)
        {
            return false;
        }

        if (next.StatusId <= ImportStatus.Parsing.Id)
        {
            await CompareAsync(context, next.Id, ct).ConfigureAwait(false);
        }
        else
        {
            await ApplyAsync(context, next.Id, ct).ConfigureAwait(false);
        }

        return true;
    }

    private async Task CompareAsync(MdmDbContext context, Guid id, CancellationToken ct)
    {
        await AdvanceAsync(context, id, import => import.StartComparing(), ct).ConfigureAwait(false);
        await context.ImportDiffs.Where(d => d.ImportId == id).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        var file = await context.ImportFiles.AsNoTracking().Where(f => f.ImportId == id).Select(f => f.Content).SingleAsync(ct).ConfigureAwait(false);
        var upload = await context.ImportBatches.Where(b => b.Id == id).Select(b => new { b.CountryCode, b.FileSha256, SourceCode = b.Source.Code }).SingleAsync(ct).ConfigureAwait(false);
        var content = UnLocodeFile.Read(file);
        if (content.Failure is { } failure)
        {
            await FailAsync(context, (id, failure), ct).ConfigureAwait(false);
            return;
        }

        var repository = new GeoImportRepository(context, clock);
        var earlier = await repository.ListEarlierAsync(upload.SourceCode, upload.FileSha256, ct).ConfigureAwait(false);
        var isRepeated = earlier.Any(i => i is { IsSameFile: true, IsFinished: true });
        var scope = await ScopeOfAsync(context, upload.CountryCode, ct).ConfigureAwait(false) with
        {
            OnlyLines = isRepeated ? RepeatedFile.LinesLeftOut(content, await EarlierUploads.LoadAsync(repository, earlier, ct).ConfigureAwait(false)) : null,
        };
        var diffs = UnLocodeComparison.Compare(content, scope).ToList();
        try
        {
            foreach (var chunk in diffs.Chunk(DiffChunk))
            {
                context.ImportDiffs.AddRange(chunk.Select(d => ToRecord(id, d)));
                await context.SaveChangesAsync(ct).ConfigureAwait(false);
                context.ChangeTracker.Clear();
            }
        }
        catch (DbUpdateException ex)
        {
            LogDiffsRejected(id, ex);
            context.ChangeTracker.Clear();
            await FailAsync(context, (id, NotSaved), ct).ConfigureAwait(false);
            return;
        }

        var kinds = diffs.CountBy(d => d.Kind).ToDictionary();

        // Las cuentas por clase solo describen el lote: van a su fila, en el mismo guardado que el paso.
        var batch = await context.ImportBatches.SingleAsync(b => b.Id == id, ct).ConfigureAwait(false);
        batch.AddedCount = kinds.GetValueOrDefault(DiffKind.Added);
        batch.ChangedCount = kinds.GetValueOrDefault(DiffKind.Changed);
        batch.RemovedCount = kinds.GetValueOrDefault(DiffKind.Removed);
        batch.ErrorCount = kinds.GetValueOrDefault(DiffKind.Error);
        await AdvanceAsync(context, id, import => import.FinishComparing(diffs.Count(d => d.RequiresDecision)), ct).ConfigureAwait(false);
        LogCompared(id, diffs.Count);
    }

    private static async Task<ImportScope> ScopeOfAsync(MdmDbContext context, string? country, CancellationToken ct)
    {
        var (trade, active, official) = ((byte)PlaceType.TradeLocation.Id, (byte)PlaceStatus.Active.Id, (byte)PlaceNameKind.Transliterated.Id);
        var manual = (byte)TradeOrigin.Manual.Id;
        var rows = await context.GeoPlaces.AsNoTracking()
            .Where(p => p.TypeId == trade && (country == null || p.PathSegment.StartsWith(country)))
            .Select(p => new
            {
                Place = p,
                Functions = p.Functions.Select(f => f.FunctionCode).ToList(),
                Plain = p.Names.Where(n => n.KindId == official && n.ValidTo == null).Select(n => n.Name).FirstOrDefault(),
            })
            .AsSplitQuery()
            .ToListAsync(ct).ConfigureAwait(false);
        var ports = rows.ToDictionary(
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
                r.Place.TradeOriginId == manual),
            StringComparer.Ordinal);
        var countries = await context.Countries.AsNoTracking().Where(c => c.StatusId == active).Select(c => c.Alpha2).ToListAsync(ct).ConfigureAwait(false);
        return new ImportScope(ports, countries.ToHashSet(StringComparer.Ordinal), country);
    }

    private async Task ApplyAsync(MdmDbContext context, Guid id, CancellationToken ct)
    {
        await AdvanceAsync(context, id, import => import.StartApplying(), ct).ConfigureAwait(false);
        while (await ApplyChunkAsync(context, (id, ApplyChunk), ct).ConfigureAwait(false))
        {
            context.ChangeTracker.Clear();
        }

        context.ChangeTracker.Clear();
        await AdvanceAsync(context, id, import => import.FinishApplying(), ct).ConfigureAwait(false);
        LogApplied(id);
    }

    /// <summary>
    /// Un tramo en una transacción: los lugares, sus eventos, las diferencias y las cuentas del lote. Si la base lo rechaza, se repite de uno en
    /// uno para que solo quede sin aplicar el que lo causa.
    /// </summary>
    private async Task<bool> ApplyChunkAsync(MdmDbContext context, (Guid Id, int Size) target, CancellationToken ct)
    {
        var pending = await PendingAsync(context, target, ct).ConfigureAwait(false);
        try
        {
            await ApplyDiffsAsync(context, (target.Id, pending), ct).ConfigureAwait(false);
        }
        catch (DbUpdateException ex) when (pending.Count > 1)
        {
            LogChunkRejected(target.Id, ex);
            for (var i = 0; i < pending.Count; i++)
            {
                context.ChangeTracker.Clear();
                await ApplyChunkAsync(context, (target.Id, 1), ct).ConfigureAwait(false);
            }
        }
        catch (DbUpdateException ex) when (pending.Count == 1)
        {
            LogChunkRejected(target.Id, ex);
            context.ChangeTracker.Clear();
            var rejected = await PendingAsync(context, (target.Id, 1), ct).ConfigureAwait(false);
            (rejected[0].ApplyStatusId, rejected[0].ApplyError) = ((byte)DiffApplyStatus.Failed.Id, NotApplied);
            await CountAsync(context, (target.Id, rejected), ct).ConfigureAwait(false);
        }

        return pending.Count == target.Size;
    }

    private static Task<List<ImportDiffRecord>> PendingAsync(MdmDbContext context, (Guid Id, int Size) target, CancellationToken ct)
    {
        var pending = (byte)DiffApplyStatus.Pending.Id;
        return context.ImportDiffs.Where(d => d.ImportId == target.Id && d.ApplyStatusId == pending)
            .OrderBy(d => d.LineNumber).ThenBy(d => d.Id).Take(target.Size).ToListAsync(ct);
    }

    private async Task ApplyDiffsAsync(MdmDbContext context, (Guid Id, List<ImportDiffRecord> Diffs) work, CancellationToken ct)
    {
        if (work.Diffs.Count == 0)
        {
            return;
        }

        var batch = await context.ImportBatches.SingleAsync(b => b.Id == work.Id, ct).ConfigureAwait(false);
        var now = clock.GetUtcNow();
        var stamp = new ImportStamp(batch.DecidedBy!, now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMillisecond)), BusinessClock.PlatformToday(clock), batch.SourceVersion);
        await new PortApplier(context, stamp).ApplyAsync(work.Diffs, ct).ConfigureAwait(false);
        await CountAsync(context, work, ct).ConfigureAwait(false);
    }

    private Task CountAsync(MdmDbContext context, (Guid Id, List<ImportDiffRecord> Diffs) work, CancellationToken ct) => AdvanceAsync(
        context, work.Id,
        import => import.RecordApplied(
            work.Diffs.Count(d => d.ApplyStatusId == DiffApplyStatus.Applied.Id), work.Diffs.Count(d => d.ApplyStatusId == DiffApplyStatus.Failed.Id)),
        ct);

    private Task FailAsync(MdmDbContext context, (Guid Id, string Reason) failure, CancellationToken ct) =>
        AdvanceAsync(context, failure.Id, import => import.FailComparing(failure.Reason), ct);

    /// <summary>
    /// Un paso del lote, con todo lo que el contexto tenga pendiente. Cada uno sube la versión, y con ella el ETag: quien sigue el lote ve
    /// las cuentas nuevas.
    /// </summary>
#pragma warning disable S107 // Dónde, qué lote, qué paso y la cancelación.
    private async Task AdvanceAsync(MdmDbContext context, Guid id, Action<GeoImport> step, CancellationToken ct)
#pragma warning restore S107
    {
        var repository = new GeoImportRepository(context, clock);
        var import = await repository.GetAsync(id, ct).ConfigureAwait(false) ?? throw new InvalidOperationException($"La importación {id} ya no existe.");
        step(import);
        await repository.UpdateAsync(import, ct).ConfigureAwait(false);
        await context.SaveChangesAsync(ct).ConfigureAwait(false);
    }

    private static ImportDiffRecord ToRecord(Guid importId, PlannedDiff diff) => new()
    {
        Id = Guid.NewGuid(),
        ImportId = importId,
        LineNumber = diff.LineNumber,
        KindId = (byte)diff.Kind.Id,
        TargetPlaceId = diff.Target?.PlaceId,
        CodeValue = diff.Code,
        Before = ToJson(diff.Before),
        After = ToJson(diff.After),
        Published = diff.Port is null ? null : JsonSerializer.Serialize(diff.Port, Json),
        BaselineVersion = diff.Target?.Version,
        RequiresDecision = diff.RequiresDecision,

        // Una línea ilegible no se aplica: su motivo se ve desde la revisión.
        ApplyStatusId = (byte)(diff.Kind == DiffKind.Error ? DiffApplyStatus.Skipped : DiffApplyStatus.Pending).Id,
        ApplyError = diff.Error,
    };

    private static string? ToJson(IReadOnlyDictionary<string, object?>? values) => values is null ? null : JsonSerializer.Serialize(values, Json);

    [LoggerMessage(Level = LogLevel.Information, Message = "Importación {Id}: {Count} diferencias listas para revisar.")]
    private partial void LogCompared(Guid id, int count);

    [LoggerMessage(Level = LogLevel.Information, Message = "Importación {Id} aplicada.")]
    private partial void LogApplied(Guid id);

    [LoggerMessage(Level = LogLevel.Error, Message = "La base rechazó las diferencias de la importación {Id}.")]
    private partial void LogDiffsRejected(Guid id, Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "La base rechazó un tramo de la importación {Id}.")]
    private partial void LogChunkRejected(Guid id, Exception exception);
}

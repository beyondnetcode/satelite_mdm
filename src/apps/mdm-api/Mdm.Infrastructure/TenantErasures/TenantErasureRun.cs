using System.Data;
using Doukast.Tenancy.Projection;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>Un lote que cedió ante otra transacción o agotó el tiempo.</summary>
/// <param name="Tenant">De quién es el lote.</param>
/// <param name="Phase">En qué fase iba.</param>
/// <param name="Size">De cuántos era; el siguiente intento, de la mitad.</param>
/// <param name="Error">El número del error de SQL Server.</param>
internal sealed record BatchSplit(Guid Tenant, string Phase, int Size, int? Error);

/// <summary>
/// El borrado de un tenant, de principio a fin: pasadas por todas las fases, hasta que una no encuentra nada. No guarda por dónde va: lo borrado ya
/// no está, así que otra réplica puede terminarlo empezando de nuevo.
/// </summary>
internal sealed class TenantErasureRun(MdmDbContext context, SessionLock turn, TenantErasureSettings settings)
{
    /// <summary>Cuántas pasadas seguidas puede cortar una clave foránea antes de darlo por fallo.</summary>
    private const int MaxConflicts = 3;

    /// <summary>Se llama cada vez que un lote cede y se parte.</summary>
    public Action<BatchSplit>? OnSplit { get; init; }

    /// <summary>Vuelve cuando terminó, cuando hay que esperar o cuando perdió el turno.</summary>
    public async Task EraseAsync(Guid tenant, CancellationToken ct)
    {
        var conflicts = 0;
        while (await ReadAsync(tenant, ct).ConfigureAwait(false) is { } order)
        {
            var since = settings.Clock.GetUtcNow();
            try
            {
                var batches = await SweepAsync(tenant, ct).ConfigureAwait(false);
                conflicts = 0;
                if (batches is null || (batches == 0 && await CloseAsync(order, since, ct).ConfigureAwait(false)))
                {
                    return;
                }
            }
            catch (Exception ex) when (SqlServerErrors.IsConstraintConflict(ex) && conflicts < MaxConflicts)
            {
                // Una petición que ya estaba en curso añadió algo que apunta a lo que se borra: se repite desde desligar.
                conflicts++;
            }
        }
    }

    private Task<TenantErasureRecord?> ReadAsync(Guid tenant, CancellationToken ct) =>
        context.TenantErasures.AsNoTracking().SingleOrDefaultAsync(e => e.TenantId == tenant, ct);

    /// <summary>Todas las fases una vez. Devuelve cuántos lotes borraron algo; nulo si otra réplica tomó el turno.</summary>
    private async Task<int?> SweepAsync(Guid tenant, CancellationToken ct)
    {
        var batches = 0;
        var batch = new ErasureBatch(Guid.Empty, settings.BatchSize);
        for (var step = 0; ;)
        {
            if (!await turn.IsHeldAsync(ct).ConfigureAwait(false) || await ReadAsync(tenant, ct).ConfigureAwait(false) is not { } order)
            {
                return null;
            }

            var steps = TenantErasureSteps.Of(context, new TenantErasure(tenant, order.CreatedUntil));
            if (step == steps.Count)
            {
                return batches;
            }

            try
            {
                if (await InTransactionAsync(steps[step], batch, ct).ConfigureAwait(false) is { } last)
                {
                    // Lo que hizo partirlo pudo ser pasajero: vuelve a crecer hasta el tamaño configurado.
                    batch = new ErasureBatch(last, Math.Min(batch.Size * 2, settings.BatchSize));
                    batches++;
                    await RecordProgressAsync(tenant, ct).ConfigureAwait(false);
                }
                else
                {
                    step++;
                    batch = new ErasureBatch(Guid.Empty, settings.BatchSize);
                }
            }
            catch (Exception ex) when (SqlServerErrors.IsContention(ex) && batch.Size > 1)
            {
                var phase = steps[step].Method;
                OnSplit?.Invoke(new BatchSplit(tenant, $"{phase.DeclaringType?.Name}.{phase.Name}", batch.Size, SqlServerErrors.NumberOf(ex)));
                batch = batch with { Size = batch.Size / 2 };
            }
        }
    }

    private async Task<Guid?> InTransactionAsync(ErasureStep step, ErasureBatch batch, CancellationToken ct)
    {
        context.ChangeTracker.Clear();
        await using var transaction = await context.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct).ConfigureAwait(false);
        var last = await step(batch, ct).ConfigureAwait(false);
        await transaction.CommitAsync(ct).ConfigureAwait(false);
        return last;
    }

    /// <summary>Fuera de la transacción del lote: dentro haría esperar a un mensaje de SSM sobre este tenant.</summary>
    private Task RecordProgressAsync(Guid tenant, CancellationToken ct)
    {
        var now = settings.Clock.GetUtcNow();
        return context.TenantErasures.Where(e => e.TenantId == tenant).ExecuteUpdateAsync(
            setters => setters.SetProperty(e => e.LastProgressAt, now).SetProperty(e => e.Attempts, 0).SetProperty(e => e.LastError, (string?)null), ct);
    }

    /// <summary>
    /// Quita la fila, y con ella abre el tenant, si nadie pidió otra cosa desde que empezó la pasada vacía. Un tenant eliminado espera además a que
    /// acabe lo que ya estaba en curso cuando se cerró. Falso si hay que dar otra pasada.
    /// </summary>
    private async Task<bool> CloseAsync(TenantErasureRecord order, DateTimeOffset since, CancellationToken ct)
    {
        var (tenant, revision, quietAt) = (order.TenantId, order.Revision, order.RequestedAt + settings.QuietPeriod);
        var row = context.TenantErasures.Where(e => e.TenantId == tenant && e.Revision == revision);
        var changed = order.CreatedUntil is null && since < quietAt
            ? await row.ExecuteUpdateAsync(setters => setters.SetProperty(e => e.NextAttemptAt, quietAt), ct).ConfigureAwait(false)
            : await row.ExecuteDeleteAsync(ct).ConfigureAwait(false);
        if (changed > 0)
        {
            await PassTurnAsync(tenant, ct).ConfigureAwait(false);
        }

        return changed > 0;
    }

    /// <summary>
    /// Quien avanzaba ya no está para decirlo: los que esperaban turno, sin fallos, cuentan desde ahora. Si no, parecerían parados hasta su primer lote.
    /// </summary>
    private Task PassTurnAsync(Guid tenant, CancellationToken ct)
    {
        var now = settings.Clock.GetUtcNow();
        return context.TenantErasures.Where(e => e.TenantId != tenant && e.Attempts == 0 && e.LastProgressAt < now)
            .ExecuteUpdateAsync(setters => setters.SetProperty(e => e.LastProgressAt, now), ct);
    }
}

using System.Data;
using Mdm.Application.StateEvents;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Mdm.Infrastructure.Messaging;

/// <summary>Deja en el outbox el estado vigente de lugares, ubicaciones y servicios; lo publica el <see cref="OutboxDispatcher"/>.</summary>
public sealed class StateRepublisher(IServiceScopeFactory scopes, IOptions<KafkaOptions> options) : IStateRepublisher
{
    private const int Chunk = 500;

    /// <summary>Cuántas veces seguidas puede ceder un tramo ante otra transacción.</summary>
    private const int MaxDeadlocks = 5;

    private static readonly string[] IgnoredFilters = [MdmDbContext.TenantFilter];

    public bool IsEnabled => options.Value.Enabled;

    public async Task<int?> TryRepublishAsync(string dataset, Guid? tenantId, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        await using var turn = await SessionLock.TryAcquireAsync(scope.ServiceProvider.GetRequiredService<MdmDbContext>(), SessionLock.Republish, ct).ConfigureAwait(false);
        if (turn is null)
        {
            return null;
        }

        return dataset switch
        {
            RepublishDatasets.Places => await PlacesAsync(ct).ConfigureAwait(false),
            RepublishDatasets.Locations => await LocationsAsync(tenantId, ct).ConfigureAwait(false),
            RepublishDatasets.Services => await ServicesAsync(tenantId, ct).ConfigureAwait(false),
            _ => throw new ArgumentOutOfRangeException(nameof(dataset), dataset, "Conjunto desconocido."),
        };
    }

    public Task<int> PlacesAsync(CancellationToken ct) => RepublishAsync<GeoPlaceRecord>(
        (db, last) => db.GeoPlaces.Include(p => p.Names).ThenInclude(n => n.Source).Include(p => p.Codes).ThenInclude(c => c.Scheme)
            .Include(p => p.Codes).ThenInclude(c => c.Source).Include(p => p.Functions).Include(p => p.Successors).AsSplitQuery()
            .Where(p => p.Id.CompareTo(last) > 0).OrderBy(p => p.Id),
        p => (p.Id, StateEvents.Of(p, OutboxCapture.Now())),
        ct);

    /// <summary>Las de un tenant o, sin él, las de todos.</summary>
    public Task<int> LocationsAsync(Guid? tenantId, CancellationToken ct) => RepublishAsync<LocationRecord>(
        (db, last) =>
        {
            var all = db.Locations.IgnoreQueryFilters(IgnoredFilters).Include(l => l.Identifiers).Where(l => l.Id.CompareTo(last) > 0);
            return (tenantId is { } id ? all.Where(l => l.TenantId == id) : all).OrderBy(l => l.Id);
        },
        l => (l.Id, StateEvents.Of(l, OutboxCapture.Now())),
        ct);

    /// <summary>Los de un tenant o, sin él, los de todos.</summary>
    public Task<int> ServicesAsync(Guid? tenantId, CancellationToken ct) => RepublishAsync<ServiceRecord>(
        (db, last) =>
        {
            var all = ServiceQueries.WithParts(db.Services.IgnoreQueryFilters(IgnoredFilters)).Where(s => s.Id.CompareTo(last) > 0);
            return (tenantId is { } id ? all.Where(s => s.TenantId == id) : all).OrderBy(s => s.Id);
        },
        s => (s.Id, StateEvents.Of(s, OutboxCapture.Now())),
        ct);

    /// <summary>
    /// Por tramos, cada uno en una transacción de lectura repetible: quien cambie una de esas filas espera a que su estado esté en el outbox, y
    /// el suyo queda detrás. Sin eso, el último registro de la clave podría ser el viejo. Quien cambia una ubicación o un servicio bloquea sus
    /// partes y su fila en otro orden, como el borrado por partes de un tenant (D-127): si se cruzan y pierde el tramo, se repite.
    /// </summary>
    private async Task<int> RepublishAsync<TRow>(
        Func<MdmDbContext, Guid, IQueryable<TRow>> next, Func<TRow, (Guid Id, OutboxMessageRecord Message)> describe, CancellationToken ct)
        where TRow : class
    {
        var (last, count, deadlocks) = (Guid.Empty, 0, 0);
        while (true)
        {
            try
            {
                var described = await RepublishChunkAsync(context => next(context, last), describe, ct).ConfigureAwait(false);
                if (described.Count == 0)
                {
                    return count;
                }

                (last, count, deadlocks) = (described[^1], count + described.Count, 0);
            }
            catch (Exception ex) when (SqlServerErrors.IsDeadlock(ex) && deadlocks < MaxDeadlocks)
            {
                deadlocks++;
            }
        }
    }

    /// <summary>Un tramo, con su contexto y su transacción. Devuelve de qué filas dejó el estado, en su orden.</summary>
    private async Task<List<Guid>> RepublishChunkAsync<TRow>(
        Func<MdmDbContext, IQueryable<TRow>> next, Func<TRow, (Guid Id, OutboxMessageRecord Message)> describe, CancellationToken ct)
        where TRow : class
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        await using var transaction = await context.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct).ConfigureAwait(false);
        var rows = await next(context).Take(Chunk).AsNoTrackingWithIdentityResolution().ToListAsync(ct).ConfigureAwait(false);
        var described = rows.ConvertAll(row => describe(row));
        context.OutboxMessages.AddRange(described.Select(d => d.Message));
        await context.SaveChangesAsync(ct).ConfigureAwait(false);
        await transaction.CommitAsync(ct).ConfigureAwait(false);
        return described.ConvertAll(d => d.Id);
    }
}

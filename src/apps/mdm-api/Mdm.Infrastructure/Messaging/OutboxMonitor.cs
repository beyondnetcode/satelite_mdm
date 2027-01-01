using Mdm.Application.StateEvents;
using Mdm.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Mdm.Infrastructure.Messaging;

/// <summary>Mide cuánto espera el primer mensaje pendiente de un flujo que esta versión publica. Los de los demás solo los cuenta.</summary>
public sealed class OutboxMonitor(MdmDbContext context, IOptions<KafkaOptions> options, TimeProvider clock) : IOutboxHealth
{
    private static readonly string[] IgnoredFilters = [MdmDbContext.TenantFilter];

    public async Task<OutboxHealth> CheckAsync(CancellationToken ct)
    {
        if (!options.Value.Enabled)
        {
            return new OutboxHealth(OutboxStatuses.Disabled, null, null);
        }

        var pending = context.OutboxMessages.IgnoreQueryFilters(IgnoredFilters).AsNoTracking().Where(m => m.PublishedAt == null);
        var unknown = await pending.CountAsync(m => !OutboxStreams.Known.Contains(m.Stream), ct).ConfigureAwait(false);
        var oldest = await pending
            .Where(m => OutboxStreams.Known.Contains(m.Stream)).OrderBy(m => m.Position).Select(m => (DateTimeOffset?)m.OccurredAt).FirstOrDefaultAsync(ct).ConfigureAwait(false);
        if (oldest is not { } since)
        {
            return new OutboxHealth(OutboxStatuses.Ok, null, unknown);
        }

        var waiting = clock.GetUtcNow() - since;
        var status = waiting > options.Value.StalledAfter ? OutboxStatuses.Stalled : OutboxStatuses.Ok;
        return new OutboxHealth(status, Math.Max(0, (long)waiting.TotalSeconds), unknown);
    }
}

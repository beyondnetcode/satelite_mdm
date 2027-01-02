using Mdm.Application.TenantErasures;
using Mdm.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>Mira la tabla, no al proceso que borra: así también se nota si no corre ninguno.</summary>
public sealed class TenantErasureMonitor(MdmDbContext context, TimeProvider clock) : ITenantErasures
{
    /// <summary>Cuánto puede pasar sin que se confirme un lote.</summary>
    internal static readonly TimeSpan StalledAfter = TimeSpan.FromMinutes(15);

    public Task<bool> IsPendingAsync(Guid tenantId, CancellationToken ct) => context.TenantErasures.AnyAsync(e => e.TenantId == tenantId, ct);

    /// <summary>
    /// Se borra un tenant a la vez, y los que esperan su turno no avanzan ni están parados. Lo está uno que falla, o todos, si no avanza ninguno.
    /// </summary>
    public async Task<TenantErasureHealth> CheckAsync(CancellationToken ct)
    {
        var pending = await context.TenantErasures.AsNoTracking().Select(e => new { e.LastProgressAt, e.Attempts }).ToListAsync(ct).ConfigureAwait(false);
        if (pending.Count == 0)
        {
            return new TenantErasureHealth(0, null);
        }

        // Desde cuándo no avanza nadie o, si alguno falla y lleva más, desde cuándo no avanza ese.
        var since = pending.Where(e => e.Attempts > 0).Select(e => e.LastProgressAt).Append(pending.Max(e => e.LastProgressAt)).Min();
        var idle = clock.GetUtcNow() - since;
        return new TenantErasureHealth(pending.Count, idle > StalledAfter ? (long)idle.TotalSeconds : null);
    }
}

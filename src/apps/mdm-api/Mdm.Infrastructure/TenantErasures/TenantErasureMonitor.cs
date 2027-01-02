using Mdm.Application.TenantErasures;
using Mdm.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>Mira la tabla, no al proceso que borra: así también se nota si no corre ninguno.</summary>
public sealed class TenantErasureMonitor(MdmDbContext context, TimeProvider clock) : ITenantErasures
{
    /// <summary>Cuánto puede pasar un borrado sin confirmar un lote.</summary>
    internal static readonly TimeSpan StalledAfter = TimeSpan.FromMinutes(15);

    public Task<bool> IsPendingAsync(Guid tenantId, CancellationToken ct) => context.TenantErasures.AnyAsync(e => e.TenantId == tenantId, ct);

    public async Task<TenantErasureHealth> CheckAsync(CancellationToken ct)
    {
        var progress = await context.TenantErasures.AsNoTracking().Select(e => e.LastProgressAt).ToListAsync(ct).ConfigureAwait(false);
        var idle = progress.Count == 0 ? TimeSpan.Zero : clock.GetUtcNow() - progress.Min();
        return new TenantErasureHealth(progress.Count, idle > StalledAfter ? (long)idle.TotalSeconds : null);
    }
}

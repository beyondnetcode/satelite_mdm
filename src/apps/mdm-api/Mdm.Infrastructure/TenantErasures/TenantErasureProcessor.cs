using Mdm.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>
/// Borra los datos de los tenants que SSM pidió borrar (D-127), de uno en uno. Solo trabaja la réplica que tiene el <see cref="SessionLock"/>; si
/// cae, otra sigue. Un tenant que falla espera cada vez más, y mientras tanto van los demás.
/// </summary>
public sealed partial class TenantErasureProcessor(IServiceScopeFactory scopes, TenantErasureSettings settings, ILogger<TenantErasureProcessor> logger)
{
    private const int ErrorLength = 500;
    private static readonly TimeSpan FirstDelay = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan MaxDelay = TimeSpan.FromMinutes(5);

    /// <summary>Trabaja el borrado que antes toca; falso si no hay ninguno o lo lleva otra réplica.</summary>
    public async Task<bool> ProcessNextAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        await using var turn = await SessionLock.TryAcquireAsync(context, SessionLock.TenantErasures, ct).ConfigureAwait(false);
        if (turn is null)
        {
            return false;
        }

        var now = settings.Clock.GetUtcNow();
        var next = await context.TenantErasures.AsNoTracking().Where(e => e.NextAttemptAt <= now)
            .OrderBy(e => e.NextAttemptAt).ThenBy(e => e.TenantId).Select(e => (Guid?)e.TenantId).FirstOrDefaultAsync(ct).ConfigureAwait(false);
        if (next is not { } tenant)
        {
            return false;
        }

        try
        {
            await new TenantErasureRun(context, turn, settings) { OnSplit = LogSplit }.EraseAsync(tenant, ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            LogFailed(tenant, ex);
            await PostponeAsync(tenant, ex, ct).ConfigureAwait(false);
        }

        return true;
    }

    /// <summary>En un contexto propio: el del borrado puede haberse quedado sin conexión.</summary>
    private async Task PostponeAsync(Guid tenant, Exception failure, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        var row = context.TenantErasures.Where(e => e.TenantId == tenant);
        var attempts = await row.Select(e => e.Attempts).FirstOrDefaultAsync(ct).ConfigureAwait(false);
        var delay = FirstDelay * Math.Pow(2, Math.Min(attempts, 10));
        var next = settings.Clock.GetUtcNow() + (delay > MaxDelay ? MaxDelay : delay);
        var message = (failure.InnerException ?? failure).Message;
        var error = message.Length > ErrorLength ? message[..ErrorLength] : message;
        await row.ExecuteUpdateAsync(
            setters => setters.SetProperty(e => e.Attempts, e => e.Attempts + 1).SetProperty(e => e.NextAttemptAt, next).SetProperty(e => e.LastError, error), ct).ConfigureAwait(false);
    }

    [LoggerMessage(EventId = 5101, EventName = "tenant_erasures.batch_split", Level = LogLevel.Warning,
        Message = "Un lote del borrado de datos cedió y se repite con la mitad: {Split}.")]
    private partial void LogSplit(BatchSplit split);

    [LoggerMessage(Level = LogLevel.Error, Message = "Falló el borrado de los datos del tenant {TenantId}; se reintentará y mientras tanto MDM no lo atiende.")]
    private partial void LogFailed(Guid tenantId, Exception exception);
}

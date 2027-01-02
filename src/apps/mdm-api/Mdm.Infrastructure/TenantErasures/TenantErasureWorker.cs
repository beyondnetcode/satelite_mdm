using Mdm.Application.TenantErasures;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>
/// Llama a <see cref="TenantErasureProcessor"/> mientras haya trabajo. Si falla, espera cada vez más, hasta 30 segundos. También deja un error en el
/// registro, cada cinco minutos, mientras un borrado lleve demasiado sin avanzar.
/// </summary>
public sealed partial class TenantErasureWorker(TenantErasureProcessor processor, IServiceScopeFactory scopes, ILogger<TenantErasureWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Idle = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan MaxDelay = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan WarnEvery = TimeSpan.FromMinutes(5);

    private DateTimeOffset _warnedAt;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var delay = Idle;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                while (await processor.ProcessNextAsync(stoppingToken).ConfigureAwait(false))
                {
                    await WarnIfStalledAsync(stoppingToken).ConfigureAwait(false);
                }

                await WarnIfStalledAsync(stoppingToken).ConfigureAwait(false);
                delay = Idle;
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                LogFailed(ex);
                delay = delay * 2 > MaxDelay ? MaxDelay : delay * 2;
            }

            await Task.Delay(delay, stoppingToken).ConfigureAwait(false);
        }
    }

    private async Task WarnIfStalledAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var clock = scope.ServiceProvider.GetRequiredService<TimeProvider>();
        if (clock.GetUtcNow() - _warnedAt < WarnEvery)
        {
            return;
        }

        var health = await scope.ServiceProvider.GetRequiredService<ITenantErasures>().CheckAsync(ct).ConfigureAwait(false);
        if (health.StalledSeconds is { } seconds)
        {
            _warnedAt = clock.GetUtcNow();
            LogStalled(seconds, health.Pending);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Falló el trabajo de borrado de datos de tenants; se reintentará.")]
    private partial void LogFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Error, Message = "El borrado de los datos de un tenant lleva {Seconds} s sin avanzar; hay {Pending} pendientes y MDM no atiende a esos tenants.")]
    private partial void LogStalled(long seconds, int pending);
}

using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Mdm.Infrastructure.Imports;

/// <summary>Sección <c>GeoImports</c>.</summary>
public sealed class GeoImportOptions
{
    public const string Section = "GeoImports";

    /// <summary>¿Trabaja esta réplica las importaciones? Sin ella, los lotes esperan.</summary>
    public bool WorkerEnabled { get; set; } = true;
}

/// <summary>Llama a <see cref="GeoImportProcessor"/> mientras haya trabajo. Si falla, espera cada vez más, hasta 30 segundos.</summary>
public sealed partial class GeoImportWorker(GeoImportProcessor processor, TimeProvider clock, ILogger<GeoImportWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Idle = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan MaxDelay = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var delay = Idle;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                while (await processor.ProcessNextAsync(stoppingToken).ConfigureAwait(false))
                {
                    delay = Idle;
                }

                delay = Idle;
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                LogFailed(ex);
                delay = delay * 2 > MaxDelay ? MaxDelay : delay * 2;
            }

            await Task.Delay(delay, clock, stoppingToken).ConfigureAwait(false);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Falló el trabajo de importaciones; se reintentará.")]
    private partial void LogFailed(Exception exception);
}

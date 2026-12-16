using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Tokens;

namespace Mdm.Presentation.Security;

/// <summary>
/// Precarga el JWKS de UMS al arrancar (MDM-SEC-13), para que la primera petición no espere la descarga
/// dentro del validador síncrono. No impide arrancar: si UMS no responde, el resolutor lo reintenta y,
/// mientras no haya JWKS, rechaza el portador (401).
/// </summary>
internal sealed partial class JwksWarmupService(IConfigurationManager<JsonWebKeySet> jwks, ILogger<JwksWarmupService> logger)
    : IHostedService
{
    /// <summary>Tope de la precarga: un UMS que no contesta no retrasa el arranque más de esto.</summary>
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(Timeout);
        try
        {
            await jwks.GetConfigurationAsync(limit.Token).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
        {
            // Cualquier fallo de la precarga (red, JSON inválido, tiempo agotado) se registra y no detiene el arranque.
            LogWarmupFailed(logger, ex.GetType().Name);
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    [LoggerMessage(EventId = 4012, EventName = "auth.jwks_warmup_failed", Level = LogLevel.Warning,
        Message = "No se pudo precargar el JWKS de UMS ({Failure}); se reintentará en la primera petición.")]
    private static partial void LogWarmupFailed(ILogger logger, string failure);
}

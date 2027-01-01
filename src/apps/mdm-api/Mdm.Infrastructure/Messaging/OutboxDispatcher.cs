using Mdm.Application.StateEvents;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Mdm.Infrastructure.Messaging;

/// <summary>Lo que el despachador necesita además del almacén y del productor.</summary>
public sealed record OutboxDispatcherSettings(IOptions<KafkaOptions> Options, TimeProvider Clock, ILoggerFactory LoggerFactory);

/// <summary>
/// Vacía el outbox en orden de <see cref="OutboxMessageRecord.Position"/>. Entrega al menos una vez: un mensaje se marca después de que Kafka lo
/// confirma, así que una caída entre ambos lo repite y el consumidor lo descarta por <c>sequence</c>. Cada réplica arranca el suyo, pero solo
/// barre la que tiene el <see cref="SessionLock"/>: dos a la vez podrían desordenar una clave. Un flujo que esta versión no conoce, escrito por
/// una más nueva, se queda pendiente sin frenar a los demás.
/// </summary>
public sealed partial class OutboxDispatcher(IServiceScopeFactory scopes, IOutboxPublisher publisher, OutboxDispatcherSettings settings) : BackgroundService
{
    private const int MaxError = 500;
    private static readonly TimeSpan PurgeEvery = TimeSpan.FromHours(1);
    private static readonly TimeSpan CheckEvery = TimeSpan.FromMinutes(1);
    private static readonly string[] IgnoredFilters = [MdmDbContext.TenantFilter];

    private readonly KafkaOptions _options = settings.Options.Value;
    private readonly TimeProvider _clock = settings.Clock;
    private readonly ILogger _logger = settings.LoggerFactory.CreateLogger<OutboxDispatcher>();
    private readonly StateRepublisher _republisher = new(scopes, settings.Options);
    private DateTimeOffset _nextPurge;
    private readonly HashSet<string> _unknown = new(StringComparer.Ordinal);
    private DateTimeOffset _nextCheck;
    private DateTimeOffset _nextUnknownCheck;

    /// <summary>Un barrido: devuelve cuántos mensajes publicó; cero si otra réplica está barriendo.</summary>
    public async Task<int> DispatchOnceAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        await using var relay = await SessionLock.TryAcquireAsync(context, SessionLock.Outbox, ct).ConfigureAwait(false);
        if (relay is null)
        {
            return 0;
        }

        // Se lee después de tomar el bloqueo, para no repetir lo que el anterior acaba de marcar.
        var pending = await Outbox(context).AsNoTracking()
            .Where(m => m.PublishedAt == null && OutboxStreams.Known.Contains(m.Stream)).OrderBy(m => m.Position).Take(_options.BatchSize).ToListAsync(ct).ConfigureAwait(false);
        if (pending.Count == 0)
        {
            await PurgeAsync(context, ct).ConfigureAwait(false);
            return 0;
        }

        var outcome = await publisher.PublishAsync(pending, ct).ConfigureAwait(false);
        if (!await relay.IsHeldAsync(ct).ConfigureAwait(false))
        {
            LogLockLost();
            return 0;
        }

        await MarkAsync(context, (pending, outcome), ct).ConfigureAwait(false);
        return outcome.Confirmed;
    }

    /// <summary>Deja en el outbox el estado vigente de todos los lugares, ubicaciones y servicios; devuelve cuántos.</summary>
    public async Task<int> RepublishAllAsync(CancellationToken ct) =>
        await _republisher.PlacesAsync(ct).ConfigureAwait(false) + await _republisher.LocationsAsync(null, ct).ConfigureAwait(false)
        + await _republisher.ServicesAsync(null, ct).ConfigureAwait(false);

    /// <summary>Deja un error en el registro si el outbox no se vacía, como mucho uno por cada <see cref="KafkaOptions.StalledAfter"/>.</summary>
    public async Task WarnIfStalledAsync(CancellationToken ct)
    {
        var now = _clock.GetUtcNow();
        if (now < _nextCheck)
        {
            return;
        }

        await using var scope = scopes.CreateAsyncScope();
        var monitor = new OutboxMonitor(scope.ServiceProvider.GetRequiredService<MdmDbContext>(), settings.Options, _clock);
        var health = await monitor.CheckAsync(ct).ConfigureAwait(false);
        if (health.Status == OutboxStatuses.Stalled)
        {
            LogStalled(health.OldestPendingSeconds ?? 0);
        }

        _nextCheck = now + (health.Status == OutboxStatuses.Stalled ? _options.StalledAfter : CheckEvery);
    }

    /// <summary>Avisa una vez de cada flujo pendiente que esta versión no sabe publicar; sus mensajes siguen pendientes.</summary>
    public async Task WarnIfUnknownAsync(CancellationToken ct)
    {
        var now = _clock.GetUtcNow();
        if (now < _nextUnknownCheck)
        {
            return;
        }

        await using var scope = scopes.CreateAsyncScope();
        var streams = await Outbox(scope.ServiceProvider.GetRequiredService<MdmDbContext>()).AsNoTracking()
            .Where(m => m.PublishedAt == null && !OutboxStreams.Known.Contains(m.Stream)).Select(m => m.Stream).Distinct().ToListAsync(ct).ConfigureAwait(false);
        foreach (var stream in streams.Where(_unknown.Add))
        {
            LogUnknownStream(stream);
        }

        _nextUnknownCheck = now + CheckEvery;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var republish = _options.RepublishOnStartup;
        while (!stoppingToken.IsCancellationRequested)
        {
            var published = 0;
            try
            {
                if (republish)
                {
                    LogRepublished(await RepublishAllAsync(stoppingToken).ConfigureAwait(false));
                    republish = false;
                }

                published = await DispatchOnceAsync(stoppingToken).ConfigureAwait(false);
                await WarnIfStalledAsync(stoppingToken).ConfigureAwait(false);
                await WarnIfUnknownAsync(stoppingToken).ConfigureAwait(false);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                LogSweepFailed(ex);
            }

            if (published < _options.BatchSize)
            {
                await Task.Delay(_options.PollInterval, _clock, stoppingToken).ConfigureAwait(false);
            }
        }
    }

    private static IQueryable<OutboxMessageRecord> Outbox(MdmDbContext context) => context.OutboxMessages.IgnoreQueryFilters(IgnoredFilters);

    /// <summary>Con sentencias directas: si mientras tanto se borraron los datos de un tenant, sus filas ya no están y no pasa nada.</summary>
    private async Task MarkAsync(MdmDbContext context, (List<OutboxMessageRecord> Messages, PublishOutcome Outcome) sweep, CancellationToken ct)
    {
        var (messages, outcome) = sweep;
        var confirmed = messages.Take(outcome.Confirmed).Select(m => m.Position).ToList();
        var now = _clock.GetUtcNow();
        if (confirmed.Count > 0)
        {
            var (first, last) = (confirmed[0], confirmed[^1]);
            await Outbox(context).Where(m => m.Position >= first && m.Position <= last && confirmed.Contains(m.Position))
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.PublishedAt, now).SetProperty(m => m.LastError, (string?)null), ct).ConfigureAwait(false);
        }

        if (outcome.Failure is { } failure)
        {
            var failed = messages[outcome.Confirmed];
            var error = failure.Message.Length > MaxError ? failure.Message[..MaxError] : failure.Message;
            LogPublishFailed(failed.Position, failed.Type, failure);
            await Outbox(context).Where(m => m.Position == failed.Position)
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.Attempts, m => m.Attempts + 1).SetProperty(m => m.LastError, error), ct).ConfigureAwait(false);
        }
    }

    private async Task PurgeAsync(MdmDbContext context, CancellationToken ct)
    {
        var now = _clock.GetUtcNow();
        if (now < _nextPurge)
        {
            return;
        }

        var until = now - _options.Retention;
        await Outbox(context).Where(m => m.PublishedAt < until).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        _nextPurge = now + PurgeEvery;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "No se pudo publicar el mensaje {Position} ({Type}) del outbox; se reintentará.")]
    private partial void LogPublishFailed(long position, string type, Exception exception);

    [LoggerMessage(Level = LogLevel.Information, Message = "Estado de {Count} lugares, ubicaciones y servicios puesto en el outbox al arrancar.")]
    private partial void LogRepublished(int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "El despachador perdió su conexión y con ella el bloqueo; lo publicado se repetirá.")]
    private partial void LogLockLost();

    [LoggerMessage(Level = LogLevel.Error, Message = "El outbox no se vacía: su primer mensaje espera desde hace {Seconds} s.")]
    private partial void LogStalled(long seconds);

    [LoggerMessage(EventId = 5001, EventName = "outbox.unknown_stream", Level = LogLevel.Warning,
        Message = "El outbox tiene mensajes del flujo {Stream}, que esta versión no sabe publicar; quedan pendientes.")]
    private partial void LogUnknownStream(string stream);

    [LoggerMessage(Level = LogLevel.Error, Message = "Falló el barrido del outbox.")]
    private partial void LogSweepFailed(Exception exception);
}

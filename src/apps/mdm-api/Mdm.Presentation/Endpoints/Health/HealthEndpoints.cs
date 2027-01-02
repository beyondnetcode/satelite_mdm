using Mdm.Application.StateEvents;

namespace Mdm.Presentation.Endpoints.Health;

/// <summary>Sondas de MDM: la de vida, que no consulta dependencias, y la de la salida de eventos, para que un monitor avise si se atasca (D-096).</summary>
public static class HealthEndpoints
{
    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/health").WithTags("Health").AllowAnonymous();
        group.MapGet("/", () => TypedResults.Ok(new HealthResponse("ok")));
        group.MapGet("/outbox", CheckOutboxAsync);
        return app;
    }

    /// <summary>503 si el outbox no se vacía. No va en la de vida: reiniciar el proceso no arregla un Kafka caído.</summary>
    private static async Task<IResult> CheckOutboxAsync(IOutboxHealth outbox, CancellationToken ct)
    {
        var health = await outbox.CheckAsync(ct).ConfigureAwait(false);
        return TypedResults.Json(
            new OutboxHealthResponse(health.Status, health.OldestPendingSeconds, health.UnknownStreamPending),
            statusCode: health.Status == OutboxStatuses.Stalled ? StatusCodes.Status503ServiceUnavailable : StatusCodes.Status200OK);
    }
}

/// <summary>Estado de la salida de eventos, segundos que lleva esperando su primer mensaje y cuántos pendientes son de flujos que esta versión no publica.</summary>
public sealed record OutboxHealthResponse(string Estado, long? OldestPendingSeconds, int? UnknownStreamPending);

/// <summary>Cuerpo de la sonda de vida.</summary>
public sealed record HealthResponse(string Estado);

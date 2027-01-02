using Mdm.Application.StateEvents;
using Mdm.Application.TenantErasures;

namespace Mdm.Presentation.Endpoints.Health;

/// <summary>Sondas de MDM: la de vida, que no consulta dependencias, y las de la salida de eventos (D-096) y los borrados de datos de un tenant (D-127), para que un monitor avise si se atascan.</summary>
public static class HealthEndpoints
{
    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/health").WithTags("Health").AllowAnonymous();
        group.MapGet("/", () => TypedResults.Ok(new HealthResponse("ok")));
        group.MapGet("/outbox", CheckOutboxAsync);
        group.MapGet("/tenant-erasures", CheckErasuresAsync);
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

    /// <summary>503 si un borrado no avanza: su tenant sigue cerrado. No dice cuál, porque la sonda es anónima.</summary>
    private static async Task<IResult> CheckErasuresAsync(ITenantErasures erasures, CancellationToken ct)
    {
        var health = await erasures.CheckAsync(ct).ConfigureAwait(false);
        var isStalled = health.StalledSeconds is not null;
        return TypedResults.Json(
            new TenantErasuresResponse(isStalled ? OutboxStatuses.Stalled : OutboxStatuses.Ok, health.Pending, health.StalledSeconds),
            statusCode: isStalled ? StatusCodes.Status503ServiceUnavailable : StatusCodes.Status200OK);
    }
}

/// <summary>Estado de los borrados, cuántos tenants están cerrados mientras se borra y cuántos segundos lleva sin avanzar el atascado.</summary>
public sealed record TenantErasuresResponse(string Estado, int Pending, long? StalledSeconds);

/// <summary>Estado de la salida de eventos, segundos que lleva esperando su primer mensaje y cuántos pendientes son de flujos que esta versión no publica.</summary>
public sealed record OutboxHealthResponse(string Estado, long? OldestPendingSeconds, int? UnknownStreamPending);

/// <summary>Cuerpo de la sonda de vida.</summary>
public sealed record HealthResponse(string Estado);

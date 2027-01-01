namespace Mdm.Application.StateEvents;

/// <summary>Cómo va la salida de eventos (D-096).</summary>
/// <param name="Status">Uno de <see cref="OutboxStatuses"/>.</param>
/// <param name="OldestPendingSeconds">Cuánto lleva esperando el mensaje más antiguo; nulo si no hay ninguno.</param>
/// <param name="UnknownStreamPending">Pendientes de flujos que esta versión no publica; no cambian el estado. Nulo sin Kafka, porque no se mira la cola.</param>
public sealed record OutboxHealth(string Status, long? OldestPendingSeconds, int? UnknownStreamPending);

public static class OutboxStatuses
{
    public const string Ok = "ok";

    /// <summary>Hay un mensaje que espera más de lo admitido: el outbox no se vacía.</summary>
    public const string Stalled = "stalled";

    /// <summary>Sin Kafka configurado no se publica, y no es una avería.</summary>
    public const string Disabled = "disabled";
}

/// <summary>Mira la cola, no al despachador: así también se nota si este no corre.</summary>
public interface IOutboxHealth
{
    Task<OutboxHealth> CheckAsync(CancellationToken ct);
}

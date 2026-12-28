namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>
/// Fila de <c>mdm.OutboxMessages</c>: un mensaje por publicar, escrito en la misma transacción que el cambio que lo origina.
/// <see cref="Position"/> fija el orden de publicación.
/// </summary>
public sealed class OutboxMessageRecord
{
    public long Position { get; set; }

    /// <summary><c>ce_id</c> del sobre CloudEvents.</summary>
    public Guid EventId { get; set; }

    /// <summary>Topic lógico; la configuración le da el nombre real.</summary>
    public string Stream { get; set; } = string.Empty;

    /// <summary><c>ce_type</c>.</summary>
    public string Type { get; set; } = string.Empty;

    /// <summary>Clave de partición y de compactación: el identificador del lugar o de la ubicación.</summary>
    public string Key { get; set; } = string.Empty;

    /// <summary>Nulo en los datos de la plataforma.</summary>
    public Guid? TenantId { get; set; }

    /// <summary>Cuerpo JSON; nulo cuando el registro se borró, y Kafka quita entonces su clave del topic.</summary>
    public string? Payload { get; set; }

    public DateTimeOffset OccurredAt { get; set; }

    public DateTimeOffset? PublishedAt { get; set; }

    public int Attempts { get; set; }

    public string? LastError { get; set; }
}

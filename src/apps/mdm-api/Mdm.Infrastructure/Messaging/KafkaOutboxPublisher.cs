using System.Globalization;
using System.Text;
using Confluent.Kafka;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.Extensions.Options;

namespace Mdm.Infrastructure.Messaging;

/// <summary>Cuántos mensajes, desde el primero, quedaron confirmados y, si no fueron todos, por qué falló el siguiente.</summary>
public sealed record PublishOutcome(int Confirmed, Exception? Failure);

/// <summary>Publica un tramo del outbox en su orden.</summary>
public interface IOutboxPublisher
{
    Task<PublishOutcome> PublishAsync(IReadOnlyList<OutboxMessageRecord> messages, CancellationToken ct);
}

/// <summary>
/// Productor Kafka idempotente (<c>acks=all</c>) con sobre CloudEvents en modo binario: los atributos van en cabeceras <c>ce_*</c> y el cuerpo es
/// el JSON del estado. Un borrado se publica sin cuerpo, que en un topic compactado quita la clave.
/// </summary>
public sealed class KafkaOutboxPublisher : IOutboxPublisher, IDisposable
{
    private readonly IProducer<string, byte[]?> _producer;
    private readonly KafkaOptions _options;

    public KafkaOutboxPublisher(IOptions<KafkaOptions> options)
    {
        ArgumentNullException.ThrowIfNull(options);
        _options = options.Value;
        var config = new ProducerConfig { BootstrapServers = _options.BootstrapServers, EnableIdempotence = true, ClientId = "mdm-api", LingerMs = 5 };
        _producer = new ProducerBuilder<string, byte[]?>(config).Build();
    }

    /// <summary>
    /// Los envía todos y espera sus confirmaciones en orden. Si uno falla, los siguientes se vuelven a enviar en el próximo barrido aunque Kafka
    /// ya los tenga: el último registro de cada clave sigue siendo el más nuevo.
    /// </summary>
    public async Task<PublishOutcome> PublishAsync(IReadOnlyList<OutboxMessageRecord> messages, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(messages);
        var sent = messages.Select(m => SendAsync(m, ct)).ToList();
        var failures = await Task.WhenAll(sent).ConfigureAwait(false);
        var first = Array.FindIndex(failures, f => f is not null);
        return first < 0 ? new PublishOutcome(messages.Count, null) : new PublishOutcome(first, failures[first]);
    }

    public void Dispose()
    {
        _producer.Flush(TimeSpan.FromSeconds(5));
        _producer.Dispose();
    }

    private async Task<Exception?> SendAsync(OutboxMessageRecord message, CancellationToken ct)
    {
        try
        {
            var body = message.Payload is null ? null : Encoding.UTF8.GetBytes(message.Payload);
            var result = await _producer.ProduceAsync(
                _options.TopicOf(message.Stream), new Message<string, byte[]?> { Key = message.Key, Value = body, Headers = HeadersOf(message) }, ct).ConfigureAwait(false);
            return result.Status == PersistenceStatus.Persisted ? null : new InvalidOperationException($"Kafka no confirmó el mensaje ({result.Status}).");
        }
        catch (KafkaException ex)
        {
            return ex;
        }
    }

    private Headers HeadersOf(OutboxMessageRecord message)
    {
        (string Name, string? Value)[] attributes =
        [
            ("ce_specversion", "1.0"),
            ("ce_id", message.EventId.ToString()),
            ("ce_type", message.Type),
            ("ce_source", _options.Source),
            ("ce_subject", message.Key),
            ("ce_time", message.OccurredAt.UtcDateTime.ToString("O", CultureInfo.InvariantCulture)),
            ("ce_tenantid", message.TenantId?.ToString()),
            ("content-type", message.Payload is null ? null : "application/json"),
        ];
        var headers = new Headers();
        foreach (var (name, value) in attributes.Where(a => a.Value is not null))
        {
            headers.Add(name, Encoding.UTF8.GetBytes(value!));
        }

        return headers;
    }
}

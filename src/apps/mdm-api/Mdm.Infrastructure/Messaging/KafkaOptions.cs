namespace Mdm.Infrastructure.Messaging;

/// <summary>
/// Publicación en Kafka (D-077), sección <c>Messaging:Kafka</c>. Sin <see cref="BootstrapServers"/> no se publica: el outbox se sigue
/// escribiendo y se vacía cuando se configure.
/// </summary>
public sealed class KafkaOptions
{
    public const string Section = "Messaging:Kafka";

    public string? BootstrapServers { get; set; }

    /// <summary>Topic compactado con el estado de cada lugar, puertos incluidos.</summary>
    public string PlaceStateTopic { get; set; } = "mdm.place.state";

    /// <summary>Topic compactado con el estado de cada ubicación de cada tenant.</summary>
    public string LocationStateTopic { get; set; } = "mdm.location.state";

    /// <summary>Topic compactado con el estado de cada servicio de cada tenant.</summary>
    public string ServiceStateTopic { get; set; } = "mdm.service.state";

    /// <summary><c>ce_source</c> del sobre CloudEvents.</summary>
    public string Source { get; set; } = "/mdm";

    /// <summary>Espera entre barridos cuando no queda nada por publicar.</summary>
    public TimeSpan PollInterval { get; set; } = TimeSpan.FromSeconds(1);

    /// <summary>Mensajes por barrido.</summary>
    public int BatchSize { get; set; } = 500;

    /// <summary>Cuánto se guarda un mensaje ya publicado.</summary>
    public TimeSpan Retention { get; set; } = TimeSpan.FromDays(7);

    /// <summary>Cuánto puede esperar un mensaje antes de dar por atascado el outbox.</summary>
    public TimeSpan StalledAfter { get; set; } = TimeSpan.FromMinutes(5);

    /// <summary>
    /// Al arrancar, publica el estado de todos los lugares, ubicaciones y servicios. Hace falta la primera vez, porque los datos cargados por las
    /// migraciones no pasaron por el outbox, y si se recrean los topics. Con la API en marcha, mejor <c>POST /api/v1/event-republications</c> (D-096).
    /// </summary>
    public bool RepublishOnStartup { get; set; }

    public bool Enabled => !string.IsNullOrWhiteSpace(BootstrapServers);

    public string TopicOf(string stream) => stream switch
    {
        OutboxStreams.Place => PlaceStateTopic,
        OutboxStreams.Location => LocationStateTopic,
        OutboxStreams.Service => ServiceStateTopic,
        _ => throw new ArgumentOutOfRangeException(nameof(stream), stream, "Topic lógico desconocido."),
    };
}

/// <summary>Topics lógicos del outbox.</summary>
public static class OutboxStreams
{
    public const string Place = "place";
    public const string Location = "location";
    public const string Service = "service";

    /// <summary>Los que esta versión sabe publicar: los mismos que resuelve <see cref="KafkaOptions.TopicOf"/>.</summary>
    public static readonly string[] Known = [Place, Location, Service];
}

using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Un registro capturado: categoría, evento y mensaje ya formateado.</summary>
public sealed record CapturedLog(string Category, EventId EventId, LogLevel Level, string Message, Exception? Exception);

/// <summary>Proveedor de registros que guarda en memoria lo que la API registra, para afirmar sobre ello.</summary>
public sealed class CapturingLoggerProvider : ILoggerProvider
{
    private readonly ConcurrentQueue<CapturedLog> _entries = new();

    public IReadOnlyList<CapturedLog> Entries => [.. _entries];

    /// <summary>Las excepciones registradas, tal como llegaron.</summary>
    public IReadOnlyList<Exception> Exceptions => [.. _entries.Select(e => e.Exception).OfType<Exception>()];

    public ILogger CreateLogger(string categoryName) => new CapturingLogger(categoryName, _entries);

    public void Dispose()
    {
        // Nada que liberar: la cola vive lo que la fábrica.
    }

    private sealed class CapturingLogger(string category, ConcurrentQueue<CapturedLog> entries) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            ArgumentNullException.ThrowIfNull(formatter);
            entries.Enqueue(new CapturedLog(category, eventId, logLevel, formatter(state, exception), exception));
        }
    }
}

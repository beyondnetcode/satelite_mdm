using System.Data.Common;
using Doukast.Tenancy.Projection;
using Mdm.Application.Common;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.TenantErasures;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Mdm.Infrastructure.IntegrationTest.Infrastructure;

/// <summary>
/// Una réplica que borra los datos de los tenants (D-127), con el registro de <c>AddInfrastructure</c>. Su reloj va adelantado, para no esperar a
/// que un tenant eliminado deje de escribir ni a que toque repetir un fallo.
/// </summary>
internal sealed class ProcesoDeBorrado : IAsyncDisposable
{
    private readonly ServiceProvider _provider;
    private readonly Watcher _watcher = new();
    private readonly SplitLog _splits = new();

    public ProcesoDeBorrado(MsSqlContainerFixture fixture, int size = 500, TimeSpan? ahead = null)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Mdm"] = fixture.ConnectionString,
            ["TenantProjection:SystemCode"] = "MDM",
            ["TenantErasures:BatchSize"] = size.ToString(System.Globalization.CultureInfo.InvariantCulture),
        }).Build();
        _provider = new ServiceCollection().AddLogging(logging => logging.AddProvider(_splits))
            .AddSingleton<TimeProvider>(new AheadClock(ahead ?? TimeSpan.FromMinutes(10)))
            .AddInfrastructure(configuration)
            .AddScoped<ITenantContext, NoTenantContext>()
            .ConfigureDbContext<MdmDbContext>(options => options.AddInterceptors(_watcher, _watcher.Locks))
            .BuildServiceProvider();
    }

    public IServiceProvider Services => _provider;

    /// <summary>Tras cada transacción confirmada del proceso, con cuántas van. Una fase sin nada que borrar también confirma la suya.</summary>
    public Func<int, Task>? OnCommitted
    {
        get => _watcher.OnCommitted;
        set => _watcher.OnCommitted = value;
    }

    /// <summary>Cuántas transacciones abrió esta réplica.</summary>
    public int Started => _watcher.Started;

    /// <summary>Al partirse un lote, con lo que quedó en el registro.</summary>
    public Action<string>? OnSplit
    {
        get => _splits.OnSplit;
        set => _splits.OnSplit = value;
    }

    /// <summary>Cuánto espera un bloqueo antes de fallar; sin él, lo que tarde el comando en agotarse.</summary>
    public TimeSpan? LockTimeout
    {
        get => _watcher.Locks.Timeout;
        set => _watcher.Locks.Timeout = value;
    }

    public Task<bool> ProcessNextAsync(CancellationToken ct) => _provider.GetRequiredService<TenantErasureProcessor>().ProcessNextAsync(ct);

    /// <summary>Hasta que no quede ninguno que toque.</summary>
    public async Task RunAsync(CancellationToken ct)
    {
        var worked = true;
        while (worked)
        {
            worked = await ProcessNextAsync(ct);
        }
    }

    /// <summary>Trabaja hasta la transacción <paramref name="commits"/> y cae, como una réplica que se apaga.</summary>
    public async Task RunUntilCutAsync(int commits, CancellationToken ct)
    {
        using var cut = CancellationTokenSource.CreateLinkedTokenSource(ct);
        OnCommitted = count => count == commits ? cut.CancelAsync() : Task.CompletedTask;
        try
        {
            await RunAsync(cut.Token);
        }
        catch (Exception) when (cut.IsCancellationRequested && !ct.IsCancellationRequested)
        {
            // Es el corte.
        }
    }

    /// <summary>Lo que dura un mensaje de SSM: apunta el borrado y confirma.</summary>
    public static Task OrderAsync(MsSqlContainerFixture fixture, Guid tenant, DateTimeOffset? until) => OrderAsync(fixture, new TenantErasure(tenant, until));

    private static async Task OrderAsync(MsSqlContainerFixture fixture, TenantErasure erasure)
    {
        await using var context = fixture.CreateContext(Guid.Empty);
        await new SqlServerTenantErasureOrder(context, TimeProvider.System).EraseAsync(erasure, CancellationToken.None);
    }

    /// <summary>
    /// Todas las fases, sobre el contexto de la prueba y dentro de su transacción si tiene una. Para comprobar qué se borra, no cómo.
    /// </summary>
    public static async Task EraseAsync(MdmDbContext context, TenantErasure erasure)
    {
        foreach (var step in TenantErasureSteps.Of(context, erasure))
        {
            for (Guid? last = Guid.Empty; last is { } after;)
            {
                last = await step(new ErasureBatch(after, 500), CancellationToken.None);
            }
        }
    }

    public ValueTask DisposeAsync() => _provider.DisposeAsync();

    private sealed class NoTenantContext : ITenantContext
    {
        public Guid? TenantId => null;
    }

    private sealed class AheadClock(TimeSpan ahead) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + ahead;
    }

    private sealed class SplitLog : ILoggerProvider, ILogger
    {
        public Action<string>? OnSplit { get; set; }

        public ILogger CreateLogger(string categoryName) => this;

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Warning;

#pragma warning disable S107 // La firma es de ILogger.
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
#pragma warning restore S107
        {
            if (eventId.Name == "tenant_erasures.batch_split")
            {
                OnSplit?.Invoke(formatter(state, exception));
            }
        }

        public void Dispose() => OnSplit = null;
    }

    private sealed class Watcher : DbTransactionInterceptor
    {
        private int _commits;

        public Func<int, Task>? OnCommitted { get; set; }

        public int Started { get; private set; }

        public LockWatcher Locks { get; } = new();

        public override ValueTask<DbTransaction> TransactionStartedAsync(
            DbConnection connection, TransactionEndEventData eventData, DbTransaction result, CancellationToken cancellationToken = default)
        {
            Started++;
            return ValueTask.FromResult(result);
        }

        public override async Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
        {
            if (OnCommitted is { } hook)
            {
                await hook(++_commits);
            }
        }
    }

    private sealed class LockWatcher : DbConnectionInterceptor
    {
        public TimeSpan? Timeout { get; set; }

        public override async Task ConnectionOpenedAsync(DbConnection connection, ConnectionEndEventData eventData, CancellationToken cancellationToken = default)
        {
            if (Timeout is { } timeout)
            {
                await using var command = connection.CreateCommand();
#pragma warning disable CA2100 // Un número de la propia prueba; SET no admite parámetros.
                command.CommandText = $"SET LOCK_TIMEOUT {(int)timeout.TotalMilliseconds}";
#pragma warning restore CA2100
                await command.ExecuteNonQueryAsync(cancellationToken);
            }
        }
    }
}

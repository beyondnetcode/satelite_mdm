using System.Text;
using System.Text.Json;
using Confluent.Kafka;
using Confluent.Kafka.Admin;
using Doukast.Tenancy.Projection;
using FluentAssertions;
using Mdm.Application.Common;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Mdm.Infrastructure.TenantErasures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Testcontainers.Kafka;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// Empezar de cero (D-072, D-127), de punta a punta: SSM publica <c>dataResetAt</c> en un Kafka real, el consumidor que arranca <c>mdm-api</c> apunta
/// el borrado, el proceso de fondo borra lo anterior y conserva lo nuevo, y las bajas salen por Kafka. Las fechas de creación son las que pone el alta, no unas forzadas. Los casos de qué se borra están en
/// <see cref="BorradoDeDatosDelTenantTest"/>.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class EmpezarDeCeroPorKafkaTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture), IAsyncDisposable
{
    private const string Topic = "ssm.tenant.state";
    private const string Group = "mdm.tenant-projection";
    private const string DeadLetters = "dlq." + Group;
    private static readonly string[] Topics = [Topic, DeadLetters, "mdm.place.state", "mdm.location.state", "mdm.service.state"];
    private static readonly TopicPartition Partition = new(Topic, 0);

    private readonly Guid _tenant = Guid.NewGuid();
    private readonly Guid _other = Guid.NewGuid();
    private KafkaContainer? _kafka;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private sealed class NoTenantContext : ITenantContext
    {
        public Guid? TenantId => null;
    }

    public async ValueTask DisposeAsync()
    {
        if (_kafka is not null)
        {
            await _kafka.DisposeAsync();
        }
    }

    [Fact]
    public async Task El_mensaje_de_SSM_borra_lo_anterior_y_conserva_lo_nuevo()
    {
        RequireSqlServer();
        await RequireKafkaAsync();
        await using var provider = Services();
        var background = provider.GetServices<IHostedService>().Where(s => s is TenantProjectionConsumer<MdmDbContext> or TenantErasureWorker or OutboxDispatcher).ToList();
        background.Should().HaveCount(3);
        using var producer = new ProducerBuilder<string, string>(new ProducerConfig { BootstrapServers = _kafka!.GetBootstrapAddress() }).Build();
        try
        {
            // Quien borra, al final: así se ve qué hace el consumidor por su cuenta.
            foreach (var service in background.Where(s => s is not TenantErasureWorker))
            {
                await service.StartAsync(Ct);
            }

            await PublishAsync(producer, (_other, 1, null));
            await UntilAppliedAsync(await PublishAsync(producer, (_tenant, 1, null)));
            var old = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "A" + Unique);
            var oldService = await AsociacionesDeServiciosTest.ServiceAsync(Fixture, _tenant, "SA" + Unique);
            var others = await LugaresDeLlenadoTest.SeedAsync(Fixture, _other, "A" + Unique);
            var reset = await LastCreationAsync();
            await Task.Delay(20, Ct);
            var later = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "B" + Unique);

            var laterService = await AsociacionesDeServiciosTest.ServiceAsync(Fixture, _tenant, "SB" + Unique);

            await UntilAppliedAsync(await PublishAsync(producer, (_tenant, 2, reset)));

            // El mensaje ya está confirmado y no falta nada: el consumidor solo apuntó el borrado.
            await using var context = Fixture.CreateContext(_tenant);
            (await context.TenantErasures.AsNoTracking().SingleAsync(e => e.TenantId == _tenant, Ct)).CreatedUntil.Should().Be(reset);
            (await context.Parties.CountAsync(Ct), await context.Locations.CountAsync(Ct), await context.Services.CountAsync(Ct)).Should().Be((2, 2, 2));
            await AuditAsync(_tenant, old.Party);
            await AuditAsync(_other, others.Party);
            (await AuditedAsync()).Should().Equal(1, 1);

            await background.OfType<TenantErasureWorker>().Single().StartAsync(Ct);
            await UntilErasedAsync();

            (await context.Parties.Select(p => p.Id).ToListAsync(Ct)).Should().Equal(later.Party);
            (await context.Locations.Select(l => l.Id).ToListAsync(Ct)).Should().Equal(later.Location);
            (await context.Services.Select(s => s.Id).ToListAsync(Ct)).Should().Equal(laterService);
            (await context.FillingSites.Select(s => s.LocationId).ToListAsync(Ct)).Should().Equal(later.Location);
            (await context.OutboxMessages.IgnoreQueryFilters().Where(m => m.Key == old.Location.ToString()).ToListAsync(Ct))
                .Should().ContainSingle().Which.Should().Match<OutboxMessageRecord>(m => m.Type == StateEvents.LocationRemovedType && m.Payload == null);
            RemovalIsPublished("mdm.location.state", old.Location).Should().BeTrue();
            RemovalIsPublished("mdm.service.state", oldService).Should().BeTrue();
            var projection = (await new TenantDirectory<MdmDbContext>(context).FindAsync(_tenant))!;
            projection.DataResetAt.Should().Be(reset);
            projection.IsOperative.Should().BeTrue();
            await using var adversary = Fixture.CreateContext(_other);
            (await adversary.Parties.Select(p => p.Id).ToListAsync(Ct)).Should().Equal(others.Party);
            (await adversary.Locations.Select(l => l.Id).ToListAsync(Ct)).Should().Equal(others.Location);
            (await AuditedAsync()).Should().Equal([1, 1], "el borrado conserva los asientos de los dos tenants (ADR-0016, D-139)");
            DeadLetterCount().Should().Be(0);
        }
        finally
        {
            foreach (var service in background)
            {
                await service.StopAsync(CancellationToken.None);
            }
        }
    }

    /// <summary>
    /// Docker publica el puerto en todas las interfaces aunque otro programa ya escuche ese mismo en 127.0.0.1, y entonces responde el otro. Si el
    /// broker no contesta pronto, se cambia de contenedor, y con él de puerto. Ya se sabe que hay Docker: si no sale a la tercera, es un fallo.
    /// </summary>
    private async Task RequireKafkaAsync()
    {
        Exception? failure = null;
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            _kafka = new KafkaBuilder("apache/kafka:4.1.1").Build();
            try
            {
                await _kafka.StartAsync(Ct);
                using var admin = new AdminClientBuilder(new AdminClientConfig { BootstrapServers = _kafka.GetBootstrapAddress() }).Build();
                admin.GetMetadata(TimeSpan.FromSeconds(10)).Brokers.Should().NotBeEmpty();
                await admin.CreateTopicsAsync(Topics.Select(t => new TopicSpecification { Name = t, NumPartitions = 1, ReplicationFactor = 1 }));
                return;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                failure = ex;
                await _kafka.DisposeAsync();
                _kafka = null;
            }
        }

        Assert.Fail($"Kafka no respondió en tres intentos: {failure!.GetType().Name}: {failure.Message.Split('\n', 2)[0]}");
    }

    /// <summary>El registro de <c>mdm-api</c>, con la misma configuración que lleva al desplegar.</summary>
    private ServiceProvider Services()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Mdm"] = Fixture.ConnectionString,
            ["TenantProjection:SystemCode"] = "MDM",
            ["TenantProjection:BootstrapServers"] = _kafka!.GetBootstrapAddress(),
            ["Messaging:Kafka:BootstrapServers"] = _kafka.GetBootstrapAddress(),
        }).Build();
        return new ServiceCollection().AddLogging().AddInfrastructure(configuration).AddScoped<ITenantContext, NoTenantContext>().BuildServiceProvider();
    }

    /// <summary>Un registro con las cabeceras y los campos del contrato de SSM.</summary>
    private static async Task<Offset> PublishAsync(IProducer<string, string> producer, (Guid Tenant, long Sequence, DateTimeOffset? ResetAt) state)
    {
        var now = DateTimeOffset.UtcNow;
        var payload = JsonSerializer.Serialize(new
        {
            tenantId = state.Tenant,
            sequence = state.Sequence,
            code = "T" + state.Tenant.ToString("N")[..12].ToUpperInvariant(),
            name = "Tenant " + state.Tenant,
            type = "EXTERNAL",
            status = TenantStatuses.Active,
            plan = "BASE",
            validFrom = "2026-01-01",
            entitlements = new[] { "MDM" },
            updatedAt = now,
            dataResetAt = state.ResetAt,
        });
        var headers = new Headers
        {
            { "ce_specversion", Encoding.UTF8.GetBytes("1.0") },
            { "ce_id", Encoding.UTF8.GetBytes(Guid.NewGuid().ToString()) },
            { "ce_type", Encoding.UTF8.GetBytes("ssm.tenant.state") },
            { "ce_source", Encoding.UTF8.GetBytes("/ssm") },
            { "ce_subject", Encoding.UTF8.GetBytes(state.Tenant.ToString()) },
            { "ce_time", Encoding.UTF8.GetBytes(now.ToString("O")) },
        };
        return (await producer.ProduceAsync(Topic, new Message<string, string> { Key = state.Tenant.ToString(), Value = payload, Headers = headers }, Ct)).Offset;
    }

    /// <summary>Espera a que el consumidor confirme ese mensaje: lo hace después de guardar, o de mandarlo a la cola de errores.</summary>
    private async Task UntilAppliedAsync(Offset offset)
    {
        using var reader = new ConsumerBuilder<Ignore, Ignore>(new ConsumerConfig { BootstrapServers = _kafka!.GetBootstrapAddress(), GroupId = Group }).Build();
        var deadline = DateTimeOffset.UtcNow.AddSeconds(60);
        while (reader.Committed([Partition], TimeSpan.FromSeconds(10)).Single().Offset.Value <= offset.Value)
        {
            DateTimeOffset.UtcNow.Should().BeBefore(deadline, $"el consumidor debe confirmar el mensaje {offset}");
            await Task.Delay(100, Ct);
        }
    }

    /// <summary>El mensaje solo apunta el borrado: lo hace después el proceso de fondo, que al terminar quita la fila.</summary>
    private async Task UntilErasedAsync()
    {
        await using var context = Fixture.CreateContext(Guid.Empty);
        var deadline = DateTimeOffset.UtcNow.AddSeconds(60);
        while (await context.TenantErasures.AnyAsync(e => e.TenantId == _tenant, Ct))
        {
            DateTimeOffset.UtcNow.Should().BeBefore(deadline, "el borrado debe terminar");
            await Task.Delay(100, Ct);
        }
    }

    /// <summary>Un asiento sobre ese socio: los datos se siembran sin pasar por un caso de uso, que es quien lo deja.</summary>
    private async Task AuditAsync(Guid tenant, Guid party)
    {
        await using var context = Fixture.CreateContext(tenant);
        new SqlServerAuditTrail(context, TimeProvider.System).Append(new AuditEntry(AuditActions.PartyRegistered, party, null, "prueba", null));
        await context.SaveChangesAsync(Ct);
    }

    /// <summary>Cuántos asientos de auditoría tiene el tenant que se borra y cuántos el otro.</summary>
    private async Task<int[]> AuditedAsync()
    {
        await using var own = Fixture.CreateContext(_tenant);
        await using var other = Fixture.CreateContext(_other);
        return [await own.AuditEntries.CountAsync(Ct), await other.AuditEntries.CountAsync(Ct)];
    }

    /// <summary>¿Llega a Kafka un registro de esa clave sin cuerpo?</summary>
    private bool RemovalIsPublished(string topic, Guid key)
    {
        var config = new ConsumerConfig { BootstrapServers = _kafka!.GetBootstrapAddress(), GroupId = "bajas", AutoOffsetReset = AutoOffsetReset.Earliest, EnableAutoCommit = false };
        using var reader = new ConsumerBuilder<string, byte[]?>(config).Build();
        reader.Assign(new TopicPartitionOffset(topic, 0, Offset.Beginning));
        var deadline = DateTimeOffset.UtcNow.AddSeconds(60);
        while (DateTimeOffset.UtcNow < deadline)
        {
            if (reader.Consume(TimeSpan.FromSeconds(1)) is { } record && record.Message.Key == key.ToString() && record.Message.Value is null)
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>La última alta del tenant: lo creado hasta ese instante es lo anterior.</summary>
    private async Task<DateTimeOffset> LastCreationAsync()
    {
        await using var context = Fixture.CreateContext(_tenant);
        DateTimeOffset[] created =
        [
            await context.Parties.MaxAsync(p => p.CreatedAt, Ct),
            await context.Locations.MaxAsync(l => l.CreatedAt, Ct),
            await context.Services.MaxAsync(s => s.CreatedAt, Ct),
        ];
        return created.Max();
    }

    private long DeadLetterCount()
    {
        using var reader = new ConsumerBuilder<Ignore, Ignore>(new ConsumerConfig { BootstrapServers = _kafka!.GetBootstrapAddress(), GroupId = "prueba" }).Build();
        return reader.QueryWatermarkOffsets(new TopicPartition(DeadLetters, 0), TimeSpan.FromSeconds(10)).High.Value;
    }
}

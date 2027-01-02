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
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Testcontainers.Kafka;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// Empezar de cero (D-072), de punta a punta: SSM publica <c>dataResetAt</c> en un Kafka real y el consumidor que arranca <c>mdm-api</c> borra
/// lo anterior y conserva lo nuevo. Las fechas de creación son las que pone el alta, no unas forzadas. Los casos de qué se borra están en
/// <see cref="BorradoDeDatosDelTenantTest"/>.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class EmpezarDeCeroPorKafkaTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture), IAsyncDisposable
{
    private const string Topic = "ssm.tenant.state";
    private const string Group = "mdm.tenant-projection";
    private const string DeadLetters = "dlq." + Group;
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
        var consumer = provider.GetServices<IHostedService>().OfType<TenantProjectionConsumer<MdmDbContext>>().Single();
        using var producer = new ProducerBuilder<string, string>(new ProducerConfig { BootstrapServers = _kafka!.GetBootstrapAddress() }).Build();
        await consumer.StartAsync(Ct);
        try
        {
            await PublishAsync(producer, (_other, 1, null));
            await UntilAppliedAsync(await PublishAsync(producer, (_tenant, 1, null)));
            var old = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "A" + Unique);
            var others = await LugaresDeLlenadoTest.SeedAsync(Fixture, _other, "A" + Unique);
            var reset = await LastCreationAsync();
            await Task.Delay(20, Ct);
            var later = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "B" + Unique);

            await UntilAppliedAsync(await PublishAsync(producer, (_tenant, 2, reset)));

            await using var context = Fixture.CreateContext(_tenant);
            (await context.Parties.Select(p => p.Id).ToListAsync(Ct)).Should().Equal(later.Party);
            (await context.Locations.Select(l => l.Id).ToListAsync(Ct)).Should().Equal(later.Location);
            (await context.FillingSites.Select(s => s.LocationId).ToListAsync(Ct)).Should().Equal(later.Location);
            (await context.OutboxMessages.IgnoreQueryFilters().Where(m => m.Key == old.Location.ToString()).ToListAsync(Ct))
                .Should().ContainSingle().Which.Should().Match<OutboxMessageRecord>(m => m.Type == StateEvents.LocationRemovedType && m.Payload == null);
            var projection = (await new TenantDirectory<MdmDbContext>(context).FindAsync(_tenant))!;
            projection.DataResetAt.Should().Be(reset);
            projection.IsOperative.Should().BeTrue();
            await using var adversary = Fixture.CreateContext(_other);
            (await adversary.Parties.Select(p => p.Id).ToListAsync(Ct)).Should().Equal(others.Party);
            (await adversary.Locations.Select(l => l.Id).ToListAsync(Ct)).Should().Equal(others.Location);
            DeadLetterCount().Should().Be(0);
        }
        finally
        {
            await consumer.StopAsync(CancellationToken.None);
        }
    }

    private async Task RequireKafkaAsync()
    {
        try
        {
            _kafka = new KafkaBuilder("apache/kafka:4.1.1").Build();
            await _kafka.StartAsync(Ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            Assert.Skip($"Docker/Kafka no disponible: {ex.GetType().Name}: {ex.Message.Split('\n', 2)[0]}");
        }

        using var admin = new AdminClientBuilder(new AdminClientConfig { BootstrapServers = _kafka.GetBootstrapAddress() }).Build();
        await admin.CreateTopicsAsync(new[] { Topic, DeadLetters }.Select(t => new TopicSpecification { Name = t, NumPartitions = 1, ReplicationFactor = 1 }));
    }

    /// <summary>El registro de <c>mdm-api</c>, con la misma configuración que lleva al desplegar.</summary>
    private ServiceProvider Services()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Mdm"] = Fixture.ConnectionString,
            ["TenantProjection:SystemCode"] = "MDM",
            ["TenantProjection:BootstrapServers"] = _kafka!.GetBootstrapAddress(),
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

    /// <summary>La última alta del tenant: lo creado hasta ese instante es lo anterior.</summary>
    private async Task<DateTimeOffset> LastCreationAsync()
    {
        await using var context = Fixture.CreateContext(_tenant);
        var (party, location) = (await context.Parties.MaxAsync(p => p.CreatedAt, Ct), await context.Locations.MaxAsync(l => l.CreatedAt, Ct));
        return party > location ? party : location;
    }

    private long DeadLetterCount()
    {
        using var reader = new ConsumerBuilder<Ignore, Ignore>(new ConsumerConfig { BootstrapServers = _kafka!.GetBootstrapAddress(), GroupId = "prueba" }).Build();
        return reader.QueryWatermarkOffsets(new TopicPartition(DeadLetters, 0), TimeSpan.FromSeconds(10)).High.Value;
    }
}

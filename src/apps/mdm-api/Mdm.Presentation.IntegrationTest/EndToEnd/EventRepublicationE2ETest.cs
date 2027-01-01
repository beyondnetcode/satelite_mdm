using System.Net;
using FluentAssertions;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Mdm.Presentation.IntegrationTest.Support;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// EV-01 y la sonda del outbox (D-096) contra SQL Server. Kafka figura configurado pero nadie despacha: lo escrito se queda en el outbox, que
/// es lo que se mira. Que de ahí llegue a otro sistema lo prueba <c>CopiaPorEventosTest</c>.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class EventRepublicationE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Republications = "/api/v1/event-republications";
    private static readonly Uri Probe = new("/health/outbox", UriKind.Relative);

    private string TokenOf(Guid tenant) => Fixture.Issue(new TokenSpec { TenantClaim = tenant.ToString(), Subject = "quien-republica" });

    private Call Republish(object body) => new(HttpMethod.Post, Republications) { Body = body, Token = TokenOf(TestJwtIssuer.InternalTenant) };

    private WebApplicationFactory<Program> WithKafka(TimeSpan stalledAfter) => Fixture.Factory.WithWebHostBuilder(builder =>
        builder.ConfigureTestServices(services => services.Configure<KafkaOptions>(o => (o.BootstrapServers, o.StalledAfter) = ("sin-uso:9092", stalledAfter))));

    private async Task<T> InDatabaseAsync<T>(Func<MdmDbContext, Task<T>> read)
    {
        await using var scope = Fixture.Factory.Services.CreateAsyncScope();
        return await read(scope.ServiceProvider.GetRequiredService<MdmDbContext>());
    }

    private Task<long> LastPositionAsync() => InDatabaseAsync(async db => await db.OutboxMessages.IgnoreQueryFilters().MaxAsync(m => (long?)m.Position, Ct) ?? 0);

    private Task<List<OutboxMessageRecord>> WrittenAfterAsync(long position) =>
        InDatabaseAsync(db => db.OutboxMessages.IgnoreQueryFilters().AsNoTracking().Where(m => m.Position > position).ToListAsync(Ct));

    private async Task<Guid> LocationOfAsync(Guid tenant)
    {
        using var response = await SendAsync(new Call(HttpMethod.Post, "/api/v1/locations")
        {
            Token = TokenOf(tenant),
            Body = new { code = NewCode("E"), name = "Patio", locationTypeCode = "WAREHOUSE", countryCode = "BR", address = new { line1 = "Rua Um", localityText = "Santos" } },
        });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await JsonOf(response)).GetProperty("id").GetGuid();
    }

    private async Task<(Guid Id, long Version)> ServiceOfAsync(Guid tenant)
    {
        using var response = await SendAsync(new Call(HttpMethod.Post, "/api/v1/services")
        {
            Token = TokenOf(tenant),
            Body = new
            {
                code = NewCode("V"), name = "Distribución", categoryCode = "TRANSPORT", unitOfMeasureCode = "DAY", usages = new[] { new { kind = "SALE" } },
            },
        });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var created = await JsonOf(response);
        return (created.GetProperty("id").GetGuid(), created.GetProperty("version").GetInt64());
    }

    [Fact]
    public async Task Se_republican_las_ubicaciones_de_un_tenant_sin_tocar_las_de_otro_y_queda_constancia()
    {
        RequireApi();
        var (ofA, ofB) = (await LocationOfAsync(TestJwtIssuer.TenantA), await LocationOfAsync(TestJwtIssuer.TenantB));
        await using var factory = WithKafka(TimeSpan.FromDays(1));
        UseApi(factory);
        var before = await LastPositionAsync();

        using var response = await SendAsync(Republish(new { dataset = "Locations", tenantId = TestJwtIssuer.TenantA }));

        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        var done = await JsonOf(response);
        var written = await WrittenAfterAsync(before);
        written.Should().HaveCount(done.GetProperty("count").GetInt32()).And.OnlyContain(m => m.TenantId == TestJwtIssuer.TenantA);
        written.Select(m => m.Key).Should().Contain(ofA.ToString()).And.NotContain(ofB.ToString());
        written.Single(m => m.Key == ofA.ToString()).Payload.Should().Contain("\"sequence\":1", "republicar no cambia la versión");

        var id = done.GetProperty("id").GetGuid();
        var entry = await InDatabaseAsync(db => db.AuditEntries.IgnoreQueryFilters().AsNoTracking().SingleAsync(a => a.OrganizationId == id, Ct));
        entry.Should().Match<AuditEntryRecord>(a => a.Action == "location.republish_requested" && a.BranchId == TestJwtIssuer.TenantA && a.ActorId == "quien-republica");

        // Sin tenant, las de todos.
        before = await LastPositionAsync();
        using var all = await SendAsync(Republish(new { dataset = "Locations" }));
        all.StatusCode.Should().Be(HttpStatusCode.OK);
        (await WrittenAfterAsync(before)).Select(m => m.Key).Should().Contain([ofA.ToString(), ofB.ToString()]);
    }

    [Fact]
    public async Task Se_republican_los_servicios_de_un_tenant_con_su_misma_version()
    {
        RequireApi();
        var (ofA, ofB) = (await ServiceOfAsync(TestJwtIssuer.TenantA), await ServiceOfAsync(TestJwtIssuer.TenantB));
        await using var factory = WithKafka(TimeSpan.FromDays(1));
        UseApi(factory);
        var before = await LastPositionAsync();

        using var response = await SendAsync(Republish(new { dataset = "Services", tenantId = TestJwtIssuer.TenantA }));

        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        var done = await JsonOf(response);
        var written = await WrittenAfterAsync(before);
        written.Should().HaveCount(done.GetProperty("count").GetInt32()).And.OnlyContain(m => m.Stream == OutboxStreams.Service && m.TenantId == TestJwtIssuer.TenantA);
        written.Select(m => m.Key).Should().NotContain(ofB.Id.ToString());
        written.Single(m => m.Key == ofA.Id.ToString()).Payload.Should().Contain($"\"sequence\":{ofA.Version},").And.Contain("\"kind\":\"SALE\"", "llega con sus partes");
    }

    [Fact]
    public async Task Se_republican_todos_los_lugares()
    {
        RequireApi();
        await using var factory = WithKafka(TimeSpan.FromDays(1));
        UseApi(factory);
        var before = await LastPositionAsync();

        using var response = await SendAsync(Republish(new { dataset = "Places" }));

        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        var places = await InDatabaseAsync(db => db.GeoPlaces.CountAsync(Ct));
        (await JsonOf(response)).GetProperty("count").GetInt32().Should().Be(places);
        (await WrittenAfterAsync(before)).Should().HaveCount(places).And.OnlyContain(m => m.Stream == OutboxStreams.Place && m.TenantId == null);
    }

    [Fact]
    public async Task Lo_que_no_vale_se_rechaza_sin_escribir_en_el_outbox()
    {
        RequireApi();
        var before = await LastPositionAsync();
        using (var response = await SendAsync(Republish(new { dataset = "Places" })))
        {
            await ShouldBeProblemAsync(response, HttpStatusCode.ServiceUnavailable, "events.not_configured");
        }

        await using var factory = WithKafka(TimeSpan.FromDays(1));
        UseApi(factory);
        using (var response = await SendAsync(Republish(new { dataset = "Todo" })))
        {
            await ShouldBeProblemAsync(response, HttpStatusCode.BadRequest, "validation.failed");
        }

        using (var response = await SendAsync(Republish(new { dataset = "Places", tenantId = TestJwtIssuer.TenantA })))
        {
            await ShouldBeProblemAsync(response, HttpStatusCode.BadRequest, "validation.failed");
        }

        using (var response = await SendAsync(Republish(new { dataset = "Locations", tenantId = Guid.NewGuid() })))
        {
            await ShouldBeProblemAsync(response, HttpStatusCode.NotFound, "common.not_found");
        }

        using (var response = await SendAsync(Republish(new { dataset = "Places" }) with { Token = TokenOf(TestJwtIssuer.TenantA) }))
        {
            await ShouldBeProblemAsync(response, HttpStatusCode.Forbidden, "auth.forbidden");
        }

        await using (var scope = Fixture.Factory.Services.CreateAsyncScope())
        {
            await using var turn = await SessionLock.TryAcquireAsync(scope.ServiceProvider.GetRequiredService<MdmDbContext>(), SessionLock.Republish, Ct);
            turn.Should().NotBeNull();
            using var response = await SendAsync(Republish(new { dataset = "Places" }));
            await ShouldBeProblemAsync(response, HttpStatusCode.Conflict, "events.republish_in_progress");
        }

        (await LastPositionAsync()).Should().Be(before);
    }

    [Fact]
    public async Task La_sonda_responde_503_si_el_primer_mensaje_espera_de_mas()
    {
        RequireApi();
        await LocationOfAsync(TestJwtIssuer.TenantA);
        await using var patient = WithKafka(TimeSpan.FromDays(1));
        await using var strict = WithKafka(TimeSpan.Zero);
        using var patientClient = patient.CreateClient();
        using var strictClient = strict.CreateClient();

        using var waiting = await patientClient.GetAsync(Probe, Ct);
        waiting.StatusCode.Should().Be(HttpStatusCode.OK);
        (await JsonOf(waiting)).GetProperty("estado").GetString().Should().Be("ok");
        using var stalled = await strictClient.GetAsync(Probe, Ct);
        stalled.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        var body = await JsonOf(stalled);
        body.GetProperty("estado").GetString().Should().Be("stalled");
        body.GetProperty("oldestPendingSeconds").GetInt64().Should().BeGreaterThanOrEqualTo(0);
    }

    [Fact]
    public async Task La_sonda_cuenta_los_mensajes_de_flujos_desconocidos_sin_cambiar_su_estado()
    {
        RequireApi();
        await LocationOfAsync(TestJwtIssuer.TenantA);
        await using var patient = WithKafka(TimeSpan.FromDays(1));
        using var client = patient.CreateClient();
        async Task<(HttpStatusCode Code, string? Status, int Unknown)> ProbeAsync()
        {
            using var response = await client.GetAsync(Probe, Ct);
            var body = await JsonOf(response);
            return (response.StatusCode, body.GetProperty("estado").GetString(), body.GetProperty("unknownStreamPending").GetInt32());
        }

        (await ProbeAsync()).Should().Be((HttpStatusCode.OK, "ok", 0));

        // Llevan dos días: si contaran para el estado, sería un atasco.
        var ids = new[] { Guid.NewGuid(), Guid.NewGuid() };
        await InDatabaseAsync(db =>
        {
            db.OutboxMessages.AddRange(ids.Select(id => new OutboxMessageRecord
            {
                EventId = id, Stream = "futuro", Type = "mdm.futuro.state", Key = id.ToString(), OccurredAt = DateTimeOffset.UtcNow.AddDays(-2),
            }));
            return db.SaveChangesAsync(Ct);
        });
        try
        {
            (await ProbeAsync()).Should().Be((HttpStatusCode.OK, "ok", 2));
        }
        finally
        {
            await InDatabaseAsync(db => db.OutboxMessages.IgnoreQueryFilters().Where(m => ids.Contains(m.EventId)).ExecuteDeleteAsync(Ct));
        }
    }
}

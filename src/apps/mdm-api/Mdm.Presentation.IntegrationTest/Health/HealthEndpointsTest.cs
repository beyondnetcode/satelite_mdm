using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Mdm.Presentation.Endpoints.Health;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.Health;

/// <summary>Con la fábrica sin base de datos: la de por omisión arrancaría el trabajador de importaciones contra la base de desarrollo.</summary>
public sealed class HealthEndpointsTest(SmokeApiFactory factory) : IClassFixture<SmokeApiFactory>
{
    [Fact]
    public async Task Get_health_responde_200_con_estado_ok()
    {
        using var client = factory.CreateClient();

        var respuesta = await client.GetAsync(new Uri("/health", UriKind.Relative), TestContext.Current.CancellationToken);

        respuesta.StatusCode.Should().Be(HttpStatusCode.OK);
        var cuerpo = await respuesta.Content.ReadFromJsonAsync<HealthResponse>(TestContext.Current.CancellationToken);
        cuerpo.Should().Be(new HealthResponse("ok"));
    }

    [Fact]
    public async Task Sin_Kafka_la_sonda_del_outbox_no_da_una_averia()
    {
        using var client = factory.CreateClient();

        var respuesta = await client.GetAsync(new Uri("/health/outbox", UriKind.Relative), TestContext.Current.CancellationToken);

        respuesta.StatusCode.Should().Be(HttpStatusCode.OK);
        (await respuesta.Content.ReadFromJsonAsync<OutboxHealthResponse>(TestContext.Current.CancellationToken)).Should().Be(new OutboxHealthResponse("disabled", null, null));
    }

    [Fact]
    public async Task Sin_borrados_pendientes_su_sonda_responde_200()
    {
        using var client = factory.CreateClient();

        var respuesta = await client.GetAsync(new Uri("/health/tenant-erasures", UriKind.Relative), TestContext.Current.CancellationToken);

        respuesta.StatusCode.Should().Be(HttpStatusCode.OK);
        (await respuesta.Content.ReadFromJsonAsync<TenantErasuresResponse>(TestContext.Current.CancellationToken)).Should().Be(new TenantErasuresResponse("ok", 0, null));
    }
}

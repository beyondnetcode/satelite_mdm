using FluentAssertions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Presentation.Bootstrapping;
using Mdm.Presentation.IntegrationTest.Support;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Moq;

namespace Mdm.Presentation.IntegrationTest.Bootstrapping;

/// <summary>La composición de la API en bloques de la shell y las trazas de sus manejadores (D-087).</summary>
public sealed class BootstrappersTest(SmokeApiFactory factory) : IClassFixture<SmokeApiFactory>
{
    private const string Handler = "GetPartyQueryHandler.Handle";

    [Fact]
    public void Los_aspectos_van_despues_de_los_manejadores_y_de_los_puertos()
    {
        var order = MdmApiBootstrappers.Create(WebApplication.CreateBuilder()).Select(b => b.GetType()).ToList();

        order.Should().OnlyHaveUniqueItems();
        order.IndexOf(typeof(ApplicationBootstrapper)).Should().BeLessThan(order.IndexOf(typeof(InfrastructureBootstrapper)));
        order.IndexOf(typeof(InfrastructureBootstrapper)).Should().BeLessThan(order.IndexOf(typeof(AopBootstrapper)));
    }

    [Fact]
    public async Task Una_peticion_deja_la_traza_de_su_manejador_sin_los_valores()
    {
        using var logs = new CapturingLoggerProvider();
        await using var api = With(logs);

        using var response = await GetPartyAsync(api);

        response.IsSuccessStatusCode.Should().BeTrue();
        var traces = logs.Entries.Where(l => l.Message.Contains(Handler, StringComparison.Ordinal)).ToList();
        traces.Should().Contain(l => l.Message.StartsWith('→')).And.Contain(l => l.Message.StartsWith('←'));
        traces.Should().NotContain(l => l.Message.Contains(FakePartyReadStore.KnownPartyId.ToString(), StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Una_excepcion_del_manejador_sale_del_proxy_sin_envolver()
    {
        using var logs = new CapturingLoggerProvider();
        var store = new Mock<IPartyReadStore>();
        store.Setup(s => s.GetAsync(It.IsAny<Guid>(), It.IsAny<DateOnly>(), It.IsAny<CancellationToken>())).ThrowsAsync(new TimeoutException("dato reservado"));
        await using var api = With(logs, services =>
        {
            services.RemoveAll<IPartyReadStore>();
            services.AddScoped(_ => store.Object);
        });

        using var response = await GetPartyAsync(api);

        ((int)response.StatusCode).Should().Be(500);
        logs.Entries.Should().Contain(l => l.Message == $"✗ {Handler} falló con {nameof(TimeoutException)}");
        logs.Exceptions.Should().Contain(e => e is TimeoutException).And.NotContain(e => e is System.Reflection.TargetInvocationException);
    }

    private WebApplicationFactory<Program> With(CapturingLoggerProvider logs, Action<IServiceCollection>? configure = null) =>
        factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.AddLogging(logging => logging.AddProvider(logs).AddFilter<CapturingLoggerProvider>(null, LogLevel.Debug));
            configure?.Invoke(services);
        }));

    private static async Task<HttpResponseMessage> GetPartyAsync(WebApplicationFactory<Program> api)
    {
        using var client = api.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/parties/{FakePartyReadStore.KnownPartyId}");
        request.Headers.Add(TestAuthHandler.SubjectHeader, "usuario-de-prueba");
        return await client.SendAsync(request, TestContext.Current.CancellationToken);
    }
}

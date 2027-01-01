using System.Net;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Mdm.Presentation.Http;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.Api;

/// <summary>
/// Endurecimiento HTTP de <c>mdm-api</c> (MDM-SEC-07): cabeceras de seguridad, límite de cuerpo, 429 con
/// <c>Retry-After</c> y la guarda que impide arrancar fuera de Development con valores de desarrollo.
/// </summary>
public sealed class HttpHardeningTest : IClassFixture<HttpHardeningTest.LowLimitApiFactory>
{
    private const string PartiesUrl = "/api/v1/parties";

    private readonly LowLimitApiFactory _factory;

    public HttpHardeningTest(LowLimitApiFactory factory)
    {
        _factory = factory;
    }

    /// <summary>API de humo con cupos mínimos, para provocar el 429 sin miles de peticiones.</summary>
    public sealed class LowLimitApiFactory : SmokeApiFactory
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            ArgumentNullException.ThrowIfNull(builder);
            builder.UseSetting("HttpHardening:CreatePermitsPerMinute", "2");
            base.ConfigureWebHost(builder);
        }
    }

    /// <summary>API de humo con dos peticiones por minuto y sujeto en toda la API. El cupo va después del de la base, que lo sube para las demás pruebas.</summary>
    private sealed class LowGlobalLimitApiFactory : SmokeApiFactory
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);
            builder.UseSetting("HttpHardening:PermitsPerMinute", "2");
        }
    }

    [Fact]
    public async Task Las_peticiones_por_encima_del_cupo_global_responden_429_y_otro_sujeto_pasa()
    {
        await using var factory = new LowGlobalLimitApiFactory();
        using var client = factory.CreateClient();
        async Task<HttpResponseMessage> ReadAsync(string subject)
        {
            using var request = Authenticated(HttpMethod.Get, "/api/v1/catalogs/tax-affectation-types", subject);
            return await client.SendAsync(request, TestContext.Current.CancellationToken);
        }

        for (var i = 0; i < 2; i++)
        {
            using var allowed = await ReadAsync("lector");
            allowed.StatusCode.Should().Be(HttpStatusCode.OK);
        }

        using var rejected = await ReadAsync("lector");
        using var other = await ReadAsync("otro-lector");

        rejected.StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
        rejected.Headers.RetryAfter!.Delta.Should().BePositive();
        other.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Toda_respuesta_lleva_las_cabeceras_de_seguridad()
    {
        using var client = _factory.CreateClient();

        using var response = await client.GetAsync(new Uri("/health", UriKind.Relative), TestContext.Current.CancellationToken);

        response.Headers.GetValues("X-Content-Type-Options").Should().Equal("nosniff");
        response.Headers.GetValues("X-Frame-Options").Should().Equal("DENY");
        response.Headers.GetValues("Referrer-Policy").Should().Equal("no-referrer");
        response.Headers.GetValues("Content-Security-Policy").Single().Should().Contain("default-src 'none'");
        response.Headers.Contains("Server").Should().BeFalse();
    }

    [Fact]
    public async Task Un_cuerpo_de_mas_de_1_MB_responde_413()
    {
        using var client = _factory.CreateClient();
        using var request = Authenticated(HttpMethod.Post, PartiesUrl);
        request.Content = new StringContent(new string('x', (1024 * 1024) + 1), System.Text.Encoding.UTF8, "application/json");

        using var response = await client.SendAsync(request, TestContext.Current.CancellationToken);

        response.StatusCode.Should().Be(HttpStatusCode.RequestEntityTooLarge);
        (await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).Should().Contain("\"code\":\"request.payload_too_large\"");
    }

    [Fact]
    public async Task Las_altas_por_encima_del_cupo_responden_429_con_retry_after()
    {
        using var client = _factory.CreateClient();
        var subject = "alta-" + Guid.NewGuid().ToString("N");
        var statuses = new List<HttpStatusCode>();
        HttpResponseMessage? last = null;

        for (var i = 0; i < 3; i++)
        {
            using var request = Authenticated(HttpMethod.Post, PartiesUrl, subject);
            request.Content = new StringContent("{ no es json", System.Text.Encoding.UTF8, "application/json");
            last?.Dispose();
            last = await client.SendAsync(request, TestContext.Current.CancellationToken);
            statuses.Add(last.StatusCode);
        }

        statuses.Take(2).Should().OnlyContain(s => s == HttpStatusCode.BadRequest);
        statuses[2].Should().Be(HttpStatusCode.TooManyRequests);
        last!.Headers.RetryAfter.Should().NotBeNull();
        (await last.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).Should().Contain("\"code\":\"request.too_many_requests\"");
        last.Dispose();
    }

    /// <summary>También responde 409 a un código repetido, y comparte el cupo (MDM-SEC-09).</summary>
    [Fact]
    public async Task El_alta_de_ubicaciones_gasta_el_mismo_cupo_que_la_de_socios()
    {
        using var client = _factory.CreateClient();
        var subject = "alta-" + Guid.NewGuid().ToString("N");
        var statuses = new List<HttpStatusCode>();
        foreach (var url in new[] { PartiesUrl, "/api/v1/locations", "/api/v1/locations" })
        {
            using var request = Authenticated(HttpMethod.Post, url, subject);
            request.Content = new StringContent("{", System.Text.Encoding.UTF8, "application/json");
            using var response = await client.SendAsync(request, TestContext.Current.CancellationToken);
            statuses.Add(response.StatusCode);
        }

        statuses.Should().Equal(HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.TooManyRequests);
    }

    [Fact]
    public async Task El_cupo_es_por_sujeto_otro_usuario_no_queda_bloqueado()
    {
        using var client = _factory.CreateClient();
        var blocked = "bloqueado-" + Guid.NewGuid().ToString("N");
        for (var i = 0; i < 3; i++)
        {
            using var r = Authenticated(HttpMethod.Post, PartiesUrl, blocked);
            r.Content = new StringContent("{", System.Text.Encoding.UTF8, "application/json");
            using var _ = await client.SendAsync(r, TestContext.Current.CancellationToken);
        }

        using var other = Authenticated(HttpMethod.Post, PartiesUrl, "otro-" + Guid.NewGuid().ToString("N"));
        other.Content = new StringContent("{", System.Text.Encoding.UTF8, "application/json");
        using var response = await client.SendAsync(other, TestContext.Current.CancellationToken);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public void Fuera_de_Development_AllowedHosts_comodin_sa_y_TrustServerCertificate_impiden_arrancar()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["AllowedHosts"] = "*",
            ["ConnectionStrings:Mdm"] = "Server=db;Database=Mdm;User Id=sa;Password=x;TrustServerCertificate=True;Encrypt=False",
            ["Authentication:Jwks:Url"] = "https://ums.invalid/.well-known/jwks.json",
        }).Build();

        var problems = ProductionConfigurationGuard.Check(configuration).ToList();

        problems.Should().HaveCount(5);
        var act = () => ProductionConfigurationGuard.Enforce(configuration, new FakeEnvironment("Production"));
        act.Should().Throw<InvalidOperationException>().WithMessage("*Production*AllowedHosts*");
    }

    [Fact]
    public void Fuera_de_Development_una_configuracion_endurecida_arranca_y_en_Development_no_se_exige()
    {
        var hardened = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["AllowedHosts"] = "mdm.organizacion.example",
            ["ConnectionStrings:Mdm"] = "Server=db;Database=Mdm;User Id=mdm_app;Password=x;Encrypt=True",
            ["Authentication:Jwks:Url"] = "https://ums.organizacion.example/.well-known/jwks.json",
        }).Build();
        var development = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["AllowedHosts"] = "*" }).Build();

        ProductionConfigurationGuard.Check(hardened).Should().BeEmpty();
        var act = () => ProductionConfigurationGuard.Enforce(development, new FakeEnvironment("Development"));
        act.Should().NotThrow();
    }

    private static HttpRequestMessage Authenticated(HttpMethod method, string url, string subject = "usuario-de-prueba")
    {
        var request = new HttpRequestMessage(method, new Uri(url, UriKind.Relative));
        request.Headers.Add(TestAuthHandler.SubjectHeader, subject);
        return request;
    }

    private sealed class FakeEnvironment(string name) : Microsoft.Extensions.Hosting.IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;

        public string ApplicationName { get; set; } = "Mdm.Presentation";

        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;

        public Microsoft.Extensions.FileProviders.IFileProvider ContentRootFileProvider { get; set; } =
            new Microsoft.Extensions.FileProviders.NullFileProvider();
    }
}

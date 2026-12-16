using System.Net;
using System.Net.Http.Headers;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.Organization;

/// <summary>
/// Pruebas adversariales del portador (MDM-SEC-12, MDM-SEC-13; ASVS V9): cada mutación del token que una
/// regresión de <c>JwtBearerOptionsSetup</c> dejaría pasar responde 401, y un portador válido sin tenant o
/// sin el scope de la operación responde 403. Sin Docker: JWKS efímero y almacén de lectura falso.
/// </summary>
public sealed class JwtNegativeTest : IClassFixture<JwtApiFactory>
{
    private static readonly string TenantUrl = $"/api/v1/tenants/{FakeTenantReadStore.KnownTenantId}";

    private readonly JwtApiFactory _factory;

    public JwtNegativeTest(JwtApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Portador_expirado_responde_401()
    {
        var response = await GetAsync(_factory.Issue(new TokenSpec { ExpiresIn = TimeSpan.FromMinutes(-5) }));

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Portador_sin_exp_responde_401()
    {
        var response = await GetAsync(_factory.Issue(new TokenSpec { ExpiresIn = null }));

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Portador_de_otro_emisor_responde_401()
    {
        var response = await GetAsync(_factory.Issue(new TokenSpec { Issuer = "emisor-ajeno" }));

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Portador_HS256_firmado_con_la_clave_publica_responde_401()
    {
        var response = await GetAsync(_factory.IssueHs256WithPublicKey());

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Portador_sin_firma_alg_none_responde_401()
    {
        var response = await GetAsync(TestJwtIssuer.IssueUnsigned());

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Theory]
    [InlineData("id+jwt")]
    [InlineData("logout+jwt")]
    [InlineData("secevent+jwt")]
    public async Task Portador_con_typ_que_no_es_de_acceso_responde_401(string type)
    {
        var response = await GetAsync(_factory.Issue(new TokenSpec { Type = type }));

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Theory]
    [InlineData("JWT")]
    [InlineData("at+jwt")]
    public async Task Portador_con_typ_de_acceso_accede(string type)
    {
        var response = await GetAsync(_factory.Issue(new TokenSpec { Type = type }));

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("no-es-un-guid")]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    public async Task Portador_sin_tenant_valido_responde_403(string? tenant)
    {
        var response = await GetAsync(_factory.Issue(new TokenSpec { TenantClaim = tenant }));

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Portador_con_solo_tenant_code_como_el_token_semantico_responde_403()
    {
        // El token semántico de UMS lleva tenant_code pero no tenant_id: no se infiere el tenant del código.
        var response = await GetAsync(_factory.Issue(new TokenSpec { TenantClaim = null }));

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Lectura_sin_el_scope_de_lectura_responde_403()
    {
        var response = await GetAsync(_factory.Issue(new TokenSpec { Scopes = [TestJwtIssuer.UpdateScope] }));

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Los_scopes_se_comparan_sin_distinguir_mayusculas_como_los_deriva_UMS()
    {
        var response = await GetAsync(_factory.Issue(new TokenSpec { Scopes = [TestJwtIssuer.ReadScope.ToUpperInvariant()] }));

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Suspender_con_solo_lectura_responde_403_antes_de_mirar_el_if_match()
    {
        var response = await SendAsync(HttpMethod.Post, TenantUrl + "/suspend", _factory.Issue(new TokenSpec { Scopes = [TestJwtIssuer.ReadScope] }));

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Crear_sin_el_scope_de_alta_responde_403()
    {
        var token = _factory.Issue(new TokenSpec { Scopes = [TestJwtIssuer.ReadScope, TestJwtIssuer.UpdateScope, TestJwtIssuer.LifecycleScope] });

        var response = await SendAsync(HttpMethod.Post, "/api/v1/tenants", token);

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    private Task<HttpResponseMessage> GetAsync(string token) => SendAsync(HttpMethod.Get, TenantUrl, token);

    private async Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, string token)
    {
        using var client = _factory.CreateClient();
        using var request = new HttpRequestMessage(method, new Uri(url, UriKind.Relative));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await client.SendAsync(request, TestContext.Current.CancellationToken);
    }
}

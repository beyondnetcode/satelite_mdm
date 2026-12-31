using System.Net;
using System.Net.Http.Headers;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.Api;

/// <summary>Validación real del portador RS256 contra un JWKS efímero (sin Docker).</summary>
public sealed class JwtAuthenticationTest : IClassFixture<JwtApiFactory>
{
    private static readonly string PartyUrl = $"/api/v1/parties/{FakePartyReadStore.KnownPartyId}";

    private readonly JwtApiFactory _factory;

    public JwtAuthenticationTest(JwtApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Portador_valido_accede()
    {
        var response = await GetAsync(_factory.IssueToken());

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Portador_con_otra_audiencia_responde_401()
    {
        var response = await GetAsync(_factory.IssueToken(audience: "otro-sistema"));

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task S14_un_token_de_ssm_api_no_vale_en_mdm_api()
    {
        // Criterio S-14 del spike de ADR-0281 D13 (PI-SSM-SSO-001 PT 1.8e): el token del subticket de SSM, aunque sea
        // del mismo emisor, la misma persona y el mismo tenant, no abre la API de MDM.
        var response = await GetAsync(_factory.IssueToken(audience: "ssm-api"));

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Portador_con_kid_desconocido_responde_401()
    {
        var response = await GetAsync(_factory.IssueToken(keyId: "no-publicado"));

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Portador_sin_kid_responde_401()
    {
        var response = await GetAsync(_factory.IssueToken(keyId: null));

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Escritura_con_portador_valido_sin_if_match_responde_428()
    {
        using var client = _factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(PartyUrl + "/suspend", UriKind.Relative));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _factory.IssueToken());

        var response = await client.SendAsync(request, TestContext.Current.CancellationToken);

        response.StatusCode.Should().Be((HttpStatusCode)428);
    }

    private async Task<HttpResponseMessage> GetAsync(string token)
    {
        using var client = _factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(PartyUrl, UriKind.Relative));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await client.SendAsync(request, TestContext.Current.CancellationToken);
    }
}

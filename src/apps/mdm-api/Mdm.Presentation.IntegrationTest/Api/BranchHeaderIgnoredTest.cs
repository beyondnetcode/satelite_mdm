using System.Net;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.Api;

/// <summary>
/// La cabecera <c>X-Branch-Id</c> ya no tiene efecto (decisión del propietario 2026-12-18, deja sin efecto D-058): los
/// datos se acotan solo por el tenant del portador. Con o sin cabecera, válida o no, la respuesta es la misma.
/// </summary>
public sealed class BranchHeaderIgnoredTest(SmokeApiFactory factory) : IClassFixture<SmokeApiFactory>
{
    private const string LegacyBranchHeader = "X-Branch-Id";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private async Task<(HttpStatusCode Status, string Body)> GetAsync(string url, bool authenticated, string? branch)
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(url, UriKind.Relative));
        if (authenticated)
        {
            request.Headers.Add(TestAuthHandler.SubjectHeader, "usuario-de-prueba");
        }

        if (branch is not null)
        {
            request.Headers.TryAddWithoutValidation(LegacyBranchHeader, branch);
        }

        using var response = await client.SendAsync(request, Ct);
        return (response.StatusCode, await response.Content.ReadAsStringAsync(Ct));
    }

    [Theory]
    [InlineData("/api/v1/parties?search=org", "0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c13")]
    [InlineData("/api/v1/parties?search=org", "sede-lima")]
    [InlineData("/api/v1/parties/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11", "00000000-0000-0000-0000-000000000000")]
    [InlineData("/api/v1/parties/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11", "8f1e0000-0000-0000-0000-0000000000aa")]
    public async Task Con_cabecera_de_sede_la_respuesta_es_la_misma_que_sin_ella(string url, string branch)
    {
        var without = await GetAsync(url, authenticated: true, branch: null);
        var with = await GetAsync(url, authenticated: true, branch);

        without.Status.Should().Be(HttpStatusCode.OK, without.Body);
        with.Status.Should().Be(without.Status, with.Body);
        with.Body.Should().Be(without.Body, "el tenant es el único segmentador");
    }

    [Fact]
    public async Task Sin_portador_responde_401_con_o_sin_cabecera()
    {
        var response = await GetAsync($"/api/v1/parties/{FakePartyReadStore.KnownPartyId}", authenticated: false, "sede-lima");

        response.Status.Should().Be(HttpStatusCode.Unauthorized);
    }
}

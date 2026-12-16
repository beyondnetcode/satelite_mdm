using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.IntegrationTest.Organization;

/// <summary>
/// Cabecera opcional <c>X-Branch-Id</c> en el pipeline real, sin Docker: se valida en todo <c>/api/v1</c> después
/// de autenticar y autorizar, una vez por petición; <c>/health</c> no la mira. Las reglas de filtrado sobre datos
/// reales las prueba la suite E2E (<c>BranchScopeE2ETest</c>).
/// </summary>
public sealed class BranchSelectionTest(SmokeApiFactory factory) : IClassFixture<SmokeApiFactory>
{
    private const string ProblemJson = "application/problem+json";
    private static readonly string TenantUrl = $"/api/v1/tenants/{FakeTenantReadStore.KnownTenantId}";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private async Task<HttpResponseMessage> GetAsync(string url, bool authenticated, params string[] branchHeaders)
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(url, UriKind.Relative));
        if (authenticated)
        {
            request.Headers.Add(TestAuthHandler.SubjectHeader, "usuario-de-prueba");
        }

        foreach (var value in branchHeaders)
        {
            request.Headers.TryAddWithoutValidation(BranchHeader.Name, value);
        }

        return await client.SendAsync(request, Ct);
    }

    private static async Task<JsonElement> ProblemOf(HttpResponseMessage response, HttpStatusCode status)
    {
        var text = await response.Content.ReadAsStringAsync(Ct);
        response.StatusCode.Should().Be(status, text);
        response.Content.Headers.ContentType?.MediaType.Should().Be(ProblemJson);
        using var doc = JsonDocument.Parse(text);
        return doc.RootElement.Clone();
    }

    [Theory]
    [InlineData("/api/v1/tenants")]
    [InlineData("/api/v1/tenants/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11")]
    public async Task Sin_cabecera_responde_como_siempre(string url)
    {
        using var response = await GetAsync(url, authenticated: true);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Con_una_sede_del_tenant_responde_200()
    {
        using var response = await GetAsync(TenantUrl, authenticated: true, FakeTenantReadStore.KnownBranchId.ToString());

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData("sede-lima")]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    public async Task Guid_invalido_responde_400_validation_failed_atribuido_a_la_cabecera(string value)
    {
        using var response = await GetAsync(TenantUrl, authenticated: true, value);

        var problem = await ProblemOf(response, HttpStatusCode.BadRequest);
        problem.GetProperty("code").GetString().Should().Be("validation.failed");
        problem.GetProperty("errors").GetProperty("X-Branch-Id")[0].GetString().Should().Be("validation.branch_id_invalid");
    }

    [Fact]
    public async Task Repetida_con_valores_distintos_responde_400()
    {
        using var response = await GetAsync(TenantUrl, authenticated: true, FakeTenantReadStore.KnownBranchId.ToString(), Guid.NewGuid().ToString());

        (await ProblemOf(response, HttpStatusCode.BadRequest)).GetProperty("code").GetString().Should().Be("validation.failed");
    }

    [Fact]
    public async Task Sede_ajena_al_tenant_responde_403_branch_forbidden()
    {
        using var response = await GetAsync(TenantUrl, authenticated: true, Guid.NewGuid().ToString());

        var problem = await ProblemOf(response, HttpStatusCode.Forbidden);
        problem.GetProperty("code").GetString().Should().Be("auth.branch_forbidden");
        problem.GetProperty("type").GetString().Should().EndWith("#status.403");
    }

    [Fact]
    public async Task Sin_portador_la_autenticacion_va_primero_aunque_la_cabecera_sea_invalida()
    {
        using var response = await GetAsync(TenantUrl, authenticated: false, "sede-lima");

        (await ProblemOf(response, HttpStatusCode.Unauthorized)).GetProperty("code").GetString().Should().Be("auth.unauthenticated");
    }

    [Fact]
    public async Task Health_no_mira_la_cabecera()
    {
        using var response = await GetAsync("/health", authenticated: false, "sede-lima");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }
}

using System.Net;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.Organization;

/// <summary>
/// Matriz operación × scope (MDM-SEC-02, KIT-PRV-03): cada endpoint exige el scope de su operación y un
/// tenant; sin él responde 403 con Problem Details. Sin Docker: autenticación de prueba.
/// </summary>
public sealed class AuthorizationPolicyTest : IClassFixture<SmokeApiFactory>
{
    private const string TenantUrl = "/api/v1/tenants/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11";
    private const string BranchUrl = TenantUrl + "/branches/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c12";

    private const string RegionUrl = "/api/v1/catalogs/regional-settings/PE";

    private readonly SmokeApiFactory _factory;

    public AuthorizationPolicyTest(SmokeApiFactory factory)
    {
        _factory = factory;
    }

    public static TheoryData<string, string, string> Operaciones() => new()
    {
        { "GET", "/api/v1/tenants", TestJwtIssuer.ReadScope },
        { "GET", TenantUrl, TestJwtIssuer.ReadScope },
        { "GET", TenantUrl + "/branches", TestJwtIssuer.ReadScope },
        { "GET", BranchUrl, TestJwtIssuer.ReadScope },
        { "POST", "/api/v1/tenants", TestJwtIssuer.CreateScope },
        { "PUT", TenantUrl, TestJwtIssuer.UpdateScope },
        { "POST", TenantUrl + "/branches", TestJwtIssuer.UpdateScope },
        { "PUT", BranchUrl, TestJwtIssuer.UpdateScope },
        { "POST", TenantUrl + "/suspend", TestJwtIssuer.LifecycleScope },
        { "POST", TenantUrl + "/activate", TestJwtIssuer.LifecycleScope },
        { "DELETE", TenantUrl, TestJwtIssuer.LifecycleScope },
        { "POST", BranchUrl + "/deactivate", TestJwtIssuer.LifecycleScope },
        { "POST", BranchUrl + "/reactivate", TestJwtIssuer.LifecycleScope },
        { "DELETE", BranchUrl, TestJwtIssuer.LifecycleScope },
        { "GET", "/api/v1/geo/countries", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/geo/countries/PE", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/catalogs/regional-settings", TestJwtIssuer.RegionalReadScope },
        { "GET", RegionUrl, TestJwtIssuer.RegionalReadScope },
        { "PUT", RegionUrl, TestJwtIssuer.RegionalApproveScope },
        { "GET", "/api/v1/catalogs/currencies", TestJwtIssuer.RegionalReadScope },
        { "GET", "/api/v1/catalogs/units-of-measure", TestJwtIssuer.ServicesReadScope },
    };

    [Theory]
    [MemberData(nameof(Operaciones))]
    public async Task Sin_el_scope_de_la_operacion_responde_403(string method, string url, string required)
    {
        var others = string.Join(' ', TestJwtIssuer.AllScopes.Where(s => s != required));

        using var response = await SendAsync(method, url, new Principal(others));

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).Should().Contain("auth.forbidden");
    }

    [Theory]
    [MemberData(nameof(Operaciones))]
    public async Task Con_el_scope_pero_sin_tenant_valido_responde_403(string method, string url, string required)
    {
        using var response = await SendAsync(method, url, new Principal(required, "sin-tenant"));

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Theory]
    [MemberData(nameof(Operaciones))]
    public async Task Con_el_scope_y_el_tenant_pasa_la_autorizacion(string method, string url, string required)
    {
        // Lo de la plataforma solo lo cambia el tenant interno (D-069); lo demás, cualquiera.
        var tenant = url == RegionUrl ? TestJwtIssuer.InternalTenant : TestJwtIssuer.TenantA;
        using var response = await SendAsync(method, url, new Principal(required, tenant.ToString()));

        // Pasa la autorización: lo que responda después (200, 404, 428, 400) ya no es 401 ni 403.
        response.StatusCode.Should().NotBe(HttpStatusCode.Forbidden).And.NotBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Un_tenant_cliente_no_cambia_un_dato_de_la_plataforma_aunque_tenga_el_scope()
    {
        using var response = await SendAsync("PUT", RegionUrl, new Principal(TestJwtIssuer.RegionalApproveScope));

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    private async Task<HttpResponseMessage> SendAsync(string method, string url, Principal principal)
    {
        var (scopes, tenant) = principal;
        using var client = _factory.CreateClient();
        using var request = new HttpRequestMessage(new HttpMethod(method), new Uri(url, UriKind.Relative));
        request.Headers.Add(TestAuthHandler.SubjectHeader, "usuario-de-prueba");
        request.Headers.Add(TestAuthHandler.ScopesHeader, scopes);
        if (tenant is not null)
        {
            request.Headers.Add(TestAuthHandler.TenantHeader, tenant);
        }

        return await client.SendAsync(request, TestContext.Current.CancellationToken);
    }

    /// <summary>Scopes separados por espacios y tenant (un valor que no es GUID: sin tenant válido; nulo: el A).</summary>
    private sealed record Principal(string Scopes, string? Tenant = null);
}

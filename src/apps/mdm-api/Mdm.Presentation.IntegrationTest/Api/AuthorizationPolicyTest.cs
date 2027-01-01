using System.Net;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.Api;

/// <summary>
/// Matriz operación × scope (MDM-SEC-02, KIT-PRV-03): cada endpoint exige el scope de su operación y un
/// tenant; sin él responde 403 con Problem Details. Sin Docker: autenticación de prueba.
/// </summary>
public sealed class AuthorizationPolicyTest : IClassFixture<SmokeApiFactory>
{
    private const string PartyUrl = "/api/v1/parties/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11";
    private const string PartId = "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c12";
    private const string SiteUrl = PartyUrl + "/establishments" + PartId;

    private const string RegionUrl = "/api/v1/catalogs/regional-settings/PE";
    private const string CurrenciesUrl = "/api/v1/catalogs/currencies";
    private const string UnitsUrl = "/api/v1/catalogs/units-of-measure";
    private const string ServicesUrl = "/api/v1/services";
    private const string ServiceUrl = ServicesUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c20";
    private const string CategoriesUrl = "/api/v1/catalogs/service-categories";

    private const string PlacesUrl = "/api/v1/geo/places";
    private const string PlaceUrl = PlacesUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c13";

    private const string TradeUrl = "/api/v1/geo/trade-locations";
    private const string NameSuffix = "/names/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c15/expire";
    private const string SuccessionsUrl = "/api/v1/geo/successions";
    private const string SuccessionUrl = SuccessionsUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c16";
    private const string ResolveUrl = SuccessionUrl + "/affected-addresses/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c17/resolve";
    private const string ZonesUrl = "/api/v1/geo/postal-zones";
    private const string ZoneUrl = ZonesUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c18";
    private const string RepublicationsUrl = "/api/v1/event-republications";
    private const string SystemsUrl = "/api/v1/catalogs/external-systems";
    private const string SystemUrl = SystemsUrl + "/ERP";
    private const string ImportsUrl = "/api/v1/geo/imports";
    private const string ImportUrl = ImportsUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c14";

    private readonly SmokeApiFactory _factory;

    public AuthorizationPolicyTest(SmokeApiFactory factory)
    {
        _factory = factory;
    }

    public static TheoryData<string, string, string> Operaciones() => new()
    {
        { "GET", "/api/v1/parties", TestJwtIssuer.ReadScope },
        { "GET", PartyUrl, TestJwtIssuer.ReadScope },
        { "GET", PartyUrl + "/identifiers", TestJwtIssuer.ReadScope },
        { "GET", PartyUrl + "/roles", TestJwtIssuer.ReadScope },
        { "GET", PartyUrl + "/establishments", TestJwtIssuer.ReadScope },
        { "GET", SiteUrl, TestJwtIssuer.ReadScope },
        { "GET", "/api/v1/catalogs/identifier-schemes", TestJwtIssuer.ReadScope },
        { "GET", SystemsUrl, TestJwtIssuer.ReadScope },
        { "GET", SystemUrl, TestJwtIssuer.ReadScope },
        { "POST", SystemsUrl, TestJwtIssuer.CatalogAdminScope },
        { "PUT", SystemUrl, TestJwtIssuer.CatalogAdminScope },
        { "POST", SystemUrl + "/deactivate", TestJwtIssuer.CatalogAdminScope },
        { "POST", SystemUrl + "/activate", TestJwtIssuer.CatalogAdminScope },
        { "POST", "/api/v1/parties", TestJwtIssuer.CreateScope },
        { "POST", "/api/v1/locations", TestJwtIssuer.CreateScope },
        { "PUT", PartyUrl, TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/identifiers", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/roles", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/classifications", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/roles" + PartId + "/terminate", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/establishments", TestJwtIssuer.UpdateScope },
        { "PUT", SiteUrl, TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/suspend", TestJwtIssuer.LifecycleScope },
        { "POST", PartyUrl + "/activate", TestJwtIssuer.LifecycleScope },
        { "DELETE", PartyUrl, TestJwtIssuer.LifecycleScope },
        { "POST", SiteUrl + "/deactivate", TestJwtIssuer.LifecycleScope },
        { "POST", SiteUrl + "/reactivate", TestJwtIssuer.LifecycleScope },
        { "DELETE", SiteUrl, TestJwtIssuer.LifecycleScope },
        { "GET", "/api/v1/geo/countries", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/geo/countries/PE", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/geo/countries/PE/territorial-schema", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/geo/countries/PE/address-format", TestJwtIssuer.GeographyReadScope },
        { "GET", PlacesUrl + "?countryCode=PE", TestJwtIssuer.GeographyReadScope },
        { "GET", PlacesUrl + "/resolve?value=15", TestJwtIssuer.GeographyReadScope },
        { "GET", PlaceUrl, TestJwtIssuer.GeographyReadScope },
        { "GET", PlaceUrl + "/names", TestJwtIssuer.GeographyReadScope },
        { "GET", PlaceUrl + "/codes", TestJwtIssuer.GeographyReadScope },
        { "GET", TradeUrl + "?countryCode=PE", TestJwtIssuer.GeographyReadScope },
        { "GET", TradeUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c13", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/internal/trade-locations/PECLL", TestJwtIssuer.GeographyReadScope },
        { "GET", ImportsUrl + "?sourceCode=UNECE", TestJwtIssuer.GeographyReadScope },
        { "GET", ImportUrl, TestJwtIssuer.GeographyReadScope },
        { "GET", ImportUrl + "/diffs", TestJwtIssuer.GeographyReadScope },
        { "POST", ImportsUrl, TestJwtIssuer.GeographyMaintainScope },
        { "POST", ImportUrl + "/diff-decisions", TestJwtIssuer.GeographyApproveScope },
        { "POST", ImportUrl + "/approve", TestJwtIssuer.GeographyApproveScope },
        { "POST", ImportUrl + "/reject", TestJwtIssuer.GeographyApproveScope },
        { "PUT", PlaceUrl + "/official-name", TestJwtIssuer.GeographyMaintainScope },
        { "POST", PlaceUrl + "/names", TestJwtIssuer.GeographyMaintainScope },
        { "POST", PlaceUrl + NameSuffix, TestJwtIssuer.GeographyMaintainScope },
        { "GET", SuccessionsUrl + "?status=Proposed", TestJwtIssuer.GeographyReadScope },
        { "GET", SuccessionUrl, TestJwtIssuer.GeographyReadScope },
        { "GET", SuccessionUrl + "/affected-addresses", TestJwtIssuer.GeographyReadScope },
        { "POST", SuccessionsUrl, TestJwtIssuer.GeographyMaintainScope },
        { "POST", SuccessionUrl + "/approve", TestJwtIssuer.GeographyApproveScope },
        { "POST", SuccessionUrl + "/reject", TestJwtIssuer.GeographyApproveScope },
        { "POST", SuccessionUrl + "/participants/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c14/retry", TestJwtIssuer.GeographyApproveScope },
        { "POST", ResolveUrl, TestJwtIssuer.UpdateScope },
        { "GET", ZonesUrl + "?countryCode=PE", TestJwtIssuer.GeographyReadScope },
        { "GET", ZoneUrl, TestJwtIssuer.GeographyReadScope },
        { "POST", ZonesUrl, TestJwtIssuer.GeographyMaintainScope },
        { "PUT", ZoneUrl + "/places", TestJwtIssuer.GeographyMaintainScope },
        { "POST", ZoneUrl + "/expire", TestJwtIssuer.GeographyMaintainScope },
        { "POST", RepublicationsUrl, TestJwtIssuer.GeographyApproveScope },
        { "GET", "/api/v1/catalogs/regional-settings", TestJwtIssuer.RegionalReadScope },
        { "GET", RegionUrl, TestJwtIssuer.RegionalReadScope },
        { "PUT", RegionUrl, TestJwtIssuer.RegionalApproveScope },
        { "GET", CurrenciesUrl, TestJwtIssuer.RegionalReadScope },
        { "POST", CurrenciesUrl, TestJwtIssuer.RegionalApproveScope },
        { "PUT", CurrenciesUrl + "/PEN", TestJwtIssuer.RegionalApproveScope },
        { "POST", CurrenciesUrl + "/PEN/deactivate", TestJwtIssuer.RegionalApproveScope },
        { "POST", CurrenciesUrl + "/PEN/activate", TestJwtIssuer.RegionalApproveScope },
        { "GET", UnitsUrl, TestJwtIssuer.ServicesReadScope },
        { "GET", UnitsUrl + "/DAY", TestJwtIssuer.ServicesReadScope },
        { "POST", UnitsUrl, TestJwtIssuer.ServiceCatalogAdminScope },
        { "PUT", UnitsUrl + "/DAY", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", UnitsUrl + "/DAY/deactivate", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", UnitsUrl + "/DAY/activate", TestJwtIssuer.ServiceCatalogAdminScope },
        { "GET", CategoriesUrl, TestJwtIssuer.ServicesReadScope },
        { "GET", CategoriesUrl + "/CUSTOMS", TestJwtIssuer.ServicesReadScope },
        { "POST", CategoriesUrl, TestJwtIssuer.ServiceCatalogAdminScope },
        { "PUT", CategoriesUrl + "/CUSTOMS", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", CategoriesUrl + "/CUSTOMS/deactivate", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", CategoriesUrl + "/CUSTOMS/activate", TestJwtIssuer.ServiceCatalogAdminScope },
        { "GET", ServicesUrl, TestJwtIssuer.ServicesReadScope },
        { "GET", ServiceUrl, TestJwtIssuer.ServicesReadScope },
        { "GET", ServiceUrl + "/history", TestJwtIssuer.ServicesReadScope },
        { "POST", ServicesUrl, TestJwtIssuer.ServiceCatalogAdminScope },
        { "PUT", ServiceUrl, TestJwtIssuer.ServiceCatalogAdminScope },
        { "DELETE", ServiceUrl, TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/activation-request", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/activation-request/approve", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/activation-request/reject", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/block", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/unblock", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/discontinue", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/usages", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/usages/SALE/block", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/usages/SALE/unblock", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/usages/SALE/tax-treatments", TestJwtIssuer.ServiceCatalogAdminScope },
        { "DELETE", ServiceUrl + "/activation-request", TestJwtIssuer.ServiceCatalogAdminScope },
        { "PUT", ServiceUrl + "/usages/PURCHASE", TestJwtIssuer.ServiceCatalogAdminScope },
        { "DELETE", ServiceUrl + "/usages/PURCHASE", TestJwtIssuer.ServiceCatalogAdminScope },
        { "POST", ServiceUrl + "/usages/SALE/tax-treatments" + PartId + "/end", TestJwtIssuer.ServiceCatalogAdminScope },
        { "DELETE", ServiceUrl + "/usages/SALE/tax-treatments" + PartId, TestJwtIssuer.ServiceCatalogAdminScope },
        { "GET", "/api/v1/catalogs/tax-affectation-types", TestJwtIssuer.ServicesReadScope },
        { "GET", "/api/v1/catalogs/detraction-codes", TestJwtIssuer.ServicesReadScope },
        { "GET", "/api/v1/catalogs/additional-data-profiles", TestJwtIssuer.ServicesReadScope },
        { "GET", "/api/v1/suite-tenants", TestJwtIssuer.TenantsReadScope },
        { "GET", "/api/v1/suite-tenants/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c19", TestJwtIssuer.TenantsReadScope },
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
        var platform = url is RegionUrl or RepublicationsUrl || url.StartsWith(CurrenciesUrl, StringComparison.Ordinal) || url.StartsWith(UnitsUrl, StringComparison.Ordinal)
            || url.StartsWith(CategoriesUrl, StringComparison.Ordinal)
            || (url != ResolveUrl && url.StartsWith("/api/v1/geo/", StringComparison.Ordinal));
        var tenant = method != "GET" && platform ? TestJwtIssuer.InternalTenant : TestJwtIssuer.TenantA;
        using var response = await SendAsync(method, url, new Principal(required, tenant.ToString()));

        // Pasa la autorización: lo que responda después (200, 404, 428, 400) ya no es 401 ni 403.
        response.StatusCode.Should().NotBe(HttpStatusCode.Forbidden).And.NotBe(HttpStatusCode.Unauthorized);
    }

    [Theory]
    [InlineData("PUT", RegionUrl, TestJwtIssuer.RegionalApproveScope)]
    [InlineData("POST", CurrenciesUrl, TestJwtIssuer.RegionalApproveScope)]
    [InlineData("PUT", CurrenciesUrl + "/PEN", TestJwtIssuer.RegionalApproveScope)]
    [InlineData("POST", CurrenciesUrl + "/PEN/deactivate", TestJwtIssuer.RegionalApproveScope)]
    [InlineData("POST", CurrenciesUrl + "/PEN/activate", TestJwtIssuer.RegionalApproveScope)]
    [InlineData("POST", UnitsUrl, TestJwtIssuer.ServiceCatalogAdminScope)]
    [InlineData("PUT", UnitsUrl + "/DAY", TestJwtIssuer.ServiceCatalogAdminScope)]
    [InlineData("POST", UnitsUrl + "/DAY/deactivate", TestJwtIssuer.ServiceCatalogAdminScope)]
    [InlineData("POST", UnitsUrl + "/DAY/activate", TestJwtIssuer.ServiceCatalogAdminScope)]
    [InlineData("POST", CategoriesUrl, TestJwtIssuer.ServiceCatalogAdminScope)]
    [InlineData("PUT", CategoriesUrl + "/CUSTOMS", TestJwtIssuer.ServiceCatalogAdminScope)]
    [InlineData("POST", CategoriesUrl + "/CUSTOMS/deactivate", TestJwtIssuer.ServiceCatalogAdminScope)]
    [InlineData("POST", CategoriesUrl + "/CUSTOMS/activate", TestJwtIssuer.ServiceCatalogAdminScope)]
    [InlineData("POST", ImportsUrl, TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", ImportUrl + "/approve", TestJwtIssuer.GeographyApproveScope)]
    [InlineData("PUT", PlaceUrl + "/official-name", TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", SuccessionsUrl, TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", SuccessionUrl + "/approve", TestJwtIssuer.GeographyApproveScope)]
    [InlineData("POST", ZonesUrl, TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", RepublicationsUrl, TestJwtIssuer.GeographyApproveScope)]
    public async Task Un_tenant_cliente_no_cambia_un_dato_de_la_plataforma_aunque_tenga_el_scope(string method, string url, string scope)
    {
        using var response = await SendAsync(method, url, new Principal(scope));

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

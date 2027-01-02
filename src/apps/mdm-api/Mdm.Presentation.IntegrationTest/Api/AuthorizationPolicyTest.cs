using System.Net;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;
using Mdm.Presentation.Security;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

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
    private const string FillingSitesUrl = SiteUrl + "/filling-sites";
    private const string FillingSiteUrl = FillingSitesUrl + PartId;
    private const string ZoneOfSiteUrl = FillingSiteUrl + "/zones" + PartId;

    private const string ReferencesUrl = "/api/v1/external-references";

    private const string RegionUrl = "/api/v1/catalogs/regional-settings/PE";
    private const string CurrenciesUrl = "/api/v1/catalogs/currencies";
    private const string UnitsUrl = "/api/v1/catalogs/units-of-measure";
    private const string ServicesUrl = "/api/v1/services";
    private const string ServiceUrl = ServicesUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c20";
    private const string CategoriesUrl = "/api/v1/catalogs/service-categories";

    private const string AffectationsUrl = "/api/v1/catalogs/tax-affectation-types";
    private const string AffectationUrl = AffectationsUrl + "/PE/PE-10";
    private const string DetractionsUrl = "/api/v1/catalogs/detraction-codes";
    private const string DetractionUrl = DetractionsUrl + "/PE/PE-037";

    private const string PlacesUrl = "/api/v1/geo/places";
    private const string PlaceUrl = PlacesUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c13";

    private const string TradeUrl = "/api/v1/geo/trade-locations";
    private const string TradeAttributesUrl = TradeUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c13/trade-attributes";
    private const string NameSuffix = "/names/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c15/expire";
    private const string SuccessionsUrl = "/api/v1/geo/successions";
    private const string SuccessionUrl = SuccessionsUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c16";
    private const string ResolveUrl = SuccessionUrl + "/affected-addresses/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c17/resolve";
    private const string ZonesUrl = "/api/v1/geo/postal-zones";
    private const string ZoneUrl = ZonesUrl + "/0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c18";
    private const string RepublicationsUrl = "/api/v1/event-republications";
    private const string SystemsUrl = "/api/v1/catalogs/external-systems";
    private const string SystemUrl = SystemsUrl + "/ERP";
    private const string BusinessUnitsUrl = "/api/v1/catalogs/business-units";
    private const string AssignmentsUrl = PartyUrl + "/business-units";
    private const string RelationshipsUrl = "/api/v1/party-relationships";
    private const string KindsUrl = "/api/v1/catalogs/relationship-kinds";
    private const string RulesUrl = KindsUrl + "/PARENT_OF/role-rules";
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
        { "GET", "/api/v1/catalogs/filling-site-kinds", TestJwtIssuer.ReadScope },
        { "GET", "/api/v1/filling-sites?code=P1", TestJwtIssuer.ReadScope },
        { "GET", "/api/v1/filling-sites/batch?ids=0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c12", TestJwtIssuer.ReadScope },
        { "GET", "/api/v1/filling-sites/by-place" + PartId, TestJwtIssuer.ReadScope },
        { "GET", FillingSitesUrl, TestJwtIssuer.ReadScope },
        { "POST", FillingSitesUrl, TestJwtIssuer.UpdateScope },
        { "GET", FillingSiteUrl, TestJwtIssuer.ReadScope },
        { "PUT", FillingSiteUrl, TestJwtIssuer.UpdateScope },
        { "DELETE", FillingSiteUrl, TestJwtIssuer.LifecycleScope },
        { "POST", FillingSiteUrl + "/deactivate", TestJwtIssuer.LifecycleScope },
        { "POST", FillingSiteUrl + "/reactivate", TestJwtIssuer.LifecycleScope },
        { "POST", FillingSiteUrl + "/zones", TestJwtIssuer.UpdateScope },
        { "GET", ZoneOfSiteUrl, TestJwtIssuer.ReadScope },
        { "PUT", ZoneOfSiteUrl, TestJwtIssuer.UpdateScope },
        { "POST", ZoneOfSiteUrl + "/deactivate", TestJwtIssuer.LifecycleScope },
        { "POST", ZoneOfSiteUrl + "/reactivate", TestJwtIssuer.LifecycleScope },
        { "GET", ReferencesUrl + "?syncStatus=Linked", TestJwtIssuer.ReadScope },
        { "POST", ReferencesUrl, TestJwtIssuer.UpdateScope },
        { "GET", ReferencesUrl + PartId, TestJwtIssuer.ReadScope },
        { "DELETE", ReferencesUrl + PartId, TestJwtIssuer.UpdateScope },
        { "GET", "/api/v1/catalogs/identifier-schemes", TestJwtIssuer.ReadScope },
        { "GET", SystemUrl, TestJwtIssuer.ReadScope },
        { "POST", SystemsUrl, TestJwtIssuer.CatalogAdminScope },
        { "PUT", SystemUrl, TestJwtIssuer.CatalogAdminScope },
        { "POST", SystemUrl + "/deactivate", TestJwtIssuer.CatalogAdminScope },
        { "POST", SystemUrl + "/activate", TestJwtIssuer.CatalogAdminScope },
        { "GET", BusinessUnitsUrl + "/DEPOT", TestJwtIssuer.ReadScope },
        { "POST", BusinessUnitsUrl, TestJwtIssuer.CatalogAdminScope },
        { "PUT", BusinessUnitsUrl + "/DEPOT", TestJwtIssuer.CatalogAdminScope },
        { "POST", BusinessUnitsUrl + "/DEPOT/deactivate", TestJwtIssuer.CatalogAdminScope },
        { "POST", BusinessUnitsUrl + "/DEPOT/activate", TestJwtIssuer.CatalogAdminScope },
        { "GET", AssignmentsUrl, TestJwtIssuer.ReadScope },
        { "GET", AssignmentsUrl + PartId, TestJwtIssuer.ReadScope },
        { "POST", AssignmentsUrl, TestJwtIssuer.UpdateScope },
        { "PUT", AssignmentsUrl + PartId, TestJwtIssuer.UpdateScope },
        { "POST", AssignmentsUrl + PartId + "/end", TestJwtIssuer.UpdateScope },
        { "GET", RelationshipsUrl + "?kindCode=PARENT_OF", TestJwtIssuer.ReadScope },
        { "GET", RelationshipsUrl + PartId, TestJwtIssuer.ReadScope },
        { "POST", RelationshipsUrl, TestJwtIssuer.UpdateScope },
        { "POST", RelationshipsUrl + PartId + "/end", TestJwtIssuer.UpdateScope },
        { "GET", KindsUrl, TestJwtIssuer.ReadScope },
        { "PUT", RulesUrl, TestJwtIssuer.CatalogAdminScope },
        { "GET", RulesUrl + "/impact", TestJwtIssuer.CatalogAdminScope },
        { "POST", "/api/v1/parties", TestJwtIssuer.CreateScope },
        { "POST", "/api/v1/locations", TestJwtIssuer.CreateScope },
        { "PUT", PartyUrl, TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/identifiers", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/roles", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/classifications", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/classifications" + PartId + "/end", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/roles" + PartId + "/suspend", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/roles" + PartId + "/activate", TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/roles" + PartId + "/terminate", TestJwtIssuer.PartyApproveScope },
        { "POST", PartyUrl + "/identifiers" + PartId + "/expire", TestJwtIssuer.PartyApproveScope },
        { "POST", PartyUrl + "/establishments", TestJwtIssuer.UpdateScope },
        { "PUT", SiteUrl, TestJwtIssuer.UpdateScope },
        { "POST", PartyUrl + "/suspend", TestJwtIssuer.PartyApproveScope },
        { "POST", PartyUrl + "/activate", TestJwtIssuer.PartyApproveScope },
        { "DELETE", PartyUrl, TestJwtIssuer.PartyApproveScope },
        { "POST", SiteUrl + "/deactivate", TestJwtIssuer.LifecycleScope },
        { "POST", SiteUrl + "/reactivate", TestJwtIssuer.LifecycleScope },
        { "DELETE", SiteUrl, TestJwtIssuer.PartyApproveScope },
        { "GET", "/api/v1/geo/countries", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/geo/countries/PE", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/geo/countries/PE/territorial-schema", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/geo/countries/PE/address-format", TestJwtIssuer.GeographyReadScope },
        { "GET", "/api/v1/geo/sources", TestJwtIssuer.GeographyReadScope },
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
        { "POST", PlaceUrl + "/deactivate", TestJwtIssuer.GeographyMaintainScope },
        { "POST", PlaceUrl + "/reactivate", TestJwtIssuer.GeographyMaintainScope },
        { "POST", PlacesUrl, TestJwtIssuer.GeographyMaintainScope },
        { "POST", PlaceUrl + "/codes", TestJwtIssuer.GeographyMaintainScope },
        { "POST", PlaceUrl + "/move", TestJwtIssuer.GeographyApproveScope },
        { "POST", "/api/v1/geo/countries", TestJwtIssuer.GeographyApproveScope },
        { "POST", TradeUrl, TestJwtIssuer.GeographyApproveScope },
        { "PUT", TradeAttributesUrl, TestJwtIssuer.GeographyApproveScope },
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
        { "GET", ServiceUrl + "/external-references", TestJwtIssuer.ServicesReadScope },
        { "POST", ServiceUrl + "/external-references", TestJwtIssuer.ServicesMaintainScope },
        { "DELETE", ServiceUrl + "/external-references" + PartId, TestJwtIssuer.ServicesMaintainScope },
        { "POST", ServicesUrl, TestJwtIssuer.ServicesMaintainScope },
        { "PUT", ServiceUrl, TestJwtIssuer.ServicesMaintainScope },
        { "DELETE", ServiceUrl, TestJwtIssuer.ServicesMaintainScope },
        { "POST", ServiceUrl + "/activation-request", TestJwtIssuer.ServicesMaintainScope },
        { "POST", ServiceUrl + "/activation-request/approve", TestJwtIssuer.ServicesApproveScope },
        { "POST", ServiceUrl + "/activation-request/reject", TestJwtIssuer.ServicesApproveScope },
        { "POST", ServiceUrl + "/block", TestJwtIssuer.ServicesApproveScope },
        { "POST", ServiceUrl + "/unblock", TestJwtIssuer.ServicesApproveScope },
        { "POST", ServiceUrl + "/discontinue", TestJwtIssuer.ServicesApproveScope },
        { "POST", ServiceUrl + "/usages", TestJwtIssuer.ServicesMaintainScope },
        { "POST", ServiceUrl + "/usages/SALE/block", TestJwtIssuer.ServicesApproveScope },
        { "POST", ServiceUrl + "/usages/SALE/unblock", TestJwtIssuer.ServicesApproveScope },
        { "POST", ServiceUrl + "/usages/SALE/tax-treatments", TestJwtIssuer.ServicesMaintainScope },
        { "GET", ServiceUrl + "/usages/SALE/assignments", TestJwtIssuer.ServicesReadScope },
        { "POST", ServiceUrl + "/usages/SALE/assignments", TestJwtIssuer.ServicesApproveScope },
        { "POST", ServiceUrl + "/usages/SALE/assignments" + PartId + "/end", TestJwtIssuer.ServicesApproveScope },
        { "GET", "/api/v1/service-usage-assignments?businessUnitCode=DEPOT", TestJwtIssuer.ServicesReadScope },
        { "DELETE", ServiceUrl + "/activation-request", TestJwtIssuer.ServicesMaintainScope },
        { "PUT", ServiceUrl + "/usages/PURCHASE", TestJwtIssuer.ServicesMaintainScope },
        { "DELETE", ServiceUrl + "/usages/PURCHASE", TestJwtIssuer.ServicesMaintainScope },
        { "POST", ServiceUrl + "/usages/SALE/tax-treatments" + PartId + "/end", TestJwtIssuer.ServicesMaintainScope },
        { "DELETE", ServiceUrl + "/usages/SALE/tax-treatments" + PartId, TestJwtIssuer.ServicesMaintainScope },
        { "GET", AffectationsUrl, TestJwtIssuer.ServicesReadScope },
        { "GET", AffectationUrl, TestJwtIssuer.ServicesReadScope },
        { "POST", AffectationsUrl, TestJwtIssuer.ServicesApproveScope },
        { "PUT", AffectationUrl, TestJwtIssuer.ServicesApproveScope },
        { "POST", AffectationUrl + "/activate", TestJwtIssuer.ServicesApproveScope },
        { "POST", AffectationUrl + "/deactivate", TestJwtIssuer.ServicesApproveScope },
        { "POST", AffectationUrl + "/verify", TestJwtIssuer.ServicesApproveScope },
        { "GET", DetractionsUrl, TestJwtIssuer.ServicesReadScope },
        { "GET", DetractionUrl, TestJwtIssuer.ServicesReadScope },
        { "POST", DetractionsUrl, TestJwtIssuer.ServicesApproveScope },
        { "PUT", DetractionUrl, TestJwtIssuer.ServicesApproveScope },
        { "POST", DetractionUrl + "/activate", TestJwtIssuer.ServicesApproveScope },
        { "POST", DetractionUrl + "/deactivate", TestJwtIssuer.ServicesApproveScope },
        { "POST", DetractionUrl + "/verify", TestJwtIssuer.ServicesApproveScope },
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
            || url.StartsWith(CategoriesUrl, StringComparison.Ordinal) || url.StartsWith(BusinessUnitsUrl, StringComparison.Ordinal)
            || url.StartsWith(AffectationsUrl, StringComparison.Ordinal) || url.StartsWith(DetractionsUrl, StringComparison.Ordinal)
            || (url != ResolveUrl && url.StartsWith("/api/v1/geo/", StringComparison.Ordinal));
        var tenant = (method != "GET" && platform) || url.StartsWith(RulesUrl, StringComparison.Ordinal) ? TestJwtIssuer.InternalTenant : TestJwtIssuer.TenantA;
        using var response = await SendAsync(method, url, new Principal(required, tenant.ToString()));

        // Pasa la autorización: lo que responda después (200, 404, 428, 400) ya no es 401 ni 403.
        response.StatusCode.Should().NotBe(HttpStatusCode.Forbidden).And.NotBe(HttpStatusCode.Unauthorized);
    }

    /// <summary>Las tres lecturas que bastan con ver organizaciones o ver servicios (D-133).</summary>
    public static TheoryData<string, string, bool> Vinculables()
    {
        var others = string.Join(' ', TestJwtIssuer.AllScopes.Where(s => s is not (TestJwtIssuer.ReadScope or TestJwtIssuer.ServicesReadScope)));
        var cases = new TheoryData<string, string, bool>();
        foreach (var url in new[] { SystemsUrl, BusinessUnitsUrl, "/api/v1/business-unit-assignments?businessUnitCode=DEPOT" })
        {
            cases.Add(url, TestJwtIssuer.ReadScope, true);
            cases.Add(url, TestJwtIssuer.ServicesReadScope, true);
            cases.Add(url, others, false);
        }

        return cases;
    }

    [Theory]
    [MemberData(nameof(Vinculables))]
    public async Task Lo_que_se_vincula_a_un_servicio_lo_lee_quien_ve_organizaciones_o_ve_servicios(string url, string scopes, bool passes)
    {
        using var response = await SendAsync("GET", url, new Principal(scopes));
        using var withoutTenant = await SendAsync("GET", url, new Principal(scopes, "sin-tenant"));

        (response.StatusCode is not (HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized)).Should().Be(passes, "respondió {0}", response.StatusCode);
        withoutTenant.StatusCode.Should().Be(HttpStatusCode.Forbidden);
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
    [InlineData("POST", AffectationsUrl, TestJwtIssuer.ServicesApproveScope)]
    [InlineData("PUT", AffectationUrl, TestJwtIssuer.ServicesApproveScope)]
    [InlineData("POST", AffectationUrl + "/activate", TestJwtIssuer.ServicesApproveScope)]
    [InlineData("POST", AffectationUrl + "/deactivate", TestJwtIssuer.ServicesApproveScope)]
    [InlineData("POST", DetractionsUrl, TestJwtIssuer.ServicesApproveScope)]
    [InlineData("PUT", DetractionUrl, TestJwtIssuer.ServicesApproveScope)]
    [InlineData("POST", DetractionUrl + "/activate", TestJwtIssuer.ServicesApproveScope)]
    [InlineData("POST", DetractionUrl + "/deactivate", TestJwtIssuer.ServicesApproveScope)]
    [InlineData("POST", DetractionUrl + "/verify", TestJwtIssuer.ServicesApproveScope)]
    [InlineData("POST", BusinessUnitsUrl, TestJwtIssuer.CatalogAdminScope)]
    [InlineData("PUT", BusinessUnitsUrl + "/DEPOT", TestJwtIssuer.CatalogAdminScope)]
    [InlineData("POST", BusinessUnitsUrl + "/DEPOT/deactivate", TestJwtIssuer.CatalogAdminScope)]
    [InlineData("POST", BusinessUnitsUrl + "/DEPOT/activate", TestJwtIssuer.CatalogAdminScope)]
    [InlineData("PUT", RulesUrl, TestJwtIssuer.CatalogAdminScope)]
    [InlineData("GET", RulesUrl + "/impact", TestJwtIssuer.CatalogAdminScope)]
    [InlineData("POST", ImportsUrl, TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", ImportUrl + "/approve", TestJwtIssuer.GeographyApproveScope)]
    [InlineData("PUT", PlaceUrl + "/official-name", TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", PlaceUrl + "/deactivate", TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", PlaceUrl + "/reactivate", TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", PlacesUrl, TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", PlaceUrl + "/codes", TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", PlaceUrl + "/move", TestJwtIssuer.GeographyApproveScope)]
    [InlineData("POST", "/api/v1/geo/countries", TestJwtIssuer.GeographyApproveScope)]
    [InlineData("POST", TradeUrl, TestJwtIssuer.GeographyApproveScope)]
    [InlineData("PUT", TradeAttributesUrl, TestJwtIssuer.GeographyApproveScope)]
    [InlineData("POST", SuccessionsUrl, TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", SuccessionUrl + "/approve", TestJwtIssuer.GeographyApproveScope)]
    [InlineData("POST", ZonesUrl, TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("POST", RepublicationsUrl, TestJwtIssuer.GeographyApproveScope)]
    public async Task Un_tenant_cliente_no_cambia_un_dato_de_la_plataforma_aunque_tenga_el_scope(string method, string url, string scope)
    {
        using var response = await SendAsync(method, url, new Principal(scope));

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    /// <summary>
    /// Los nombres por omisión son los que emite la spec de MDM en UMS (<c>satelite_ums/src/provisioning/mdm/mdm-suite.json</c>, D-116).
    /// Cambiar uno aquí exige cambiarlo antes allí: sin él, nadie puede hacer esa operación.
    /// </summary>
    [Fact]
    public void Por_omision_cada_operacion_pide_la_opcion_que_UMS_emite()
    {
        var scopes = _factory.Services.GetRequiredService<IOptions<AuthorizationScopeSettings>>().Value;

        scopes.Should().BeEquivalentTo(new AuthorizationScopeSettings
        {
            Read = "mdm_ver_organizaciones.view",
            Create = "mdm_gestionar_organizaciones.manage",
            Update = "mdm_gestionar_organizaciones.manage",
            Lifecycle = "mdm_gestionar_organizaciones.manage",
            PartyApprove = "mdm_aprobar_organizaciones.approve",
            CatalogAdmin = "mdm_gestionar_catalogos_de_partes.manage",
            PartyCatalogAdmin = "mdm_gestionar_catalogos_de_partes.manage",
            GeographyRead = "mdm_ver_geografia.view",
            GeographyMaintain = "mdm_gestionar_geografia.manage",
            GeographyApprove = "mdm_aprobar_geografia.approve",
            RegionalRead = "mdm_ver_configuracion_regional.view",
            RegionalApprove = "mdm_gestionar_configuracion_regional.manage",
            ServicesRead = "mdm_ver_servicios.view",
            ServicesMaintain = "mdm_gestionar_servicios.manage",
            ServicesApprove = "mdm_aprobar_servicios.approve",
            ServiceCatalogAdmin = "mdm_gestionar_servicios.manage",
            TaxCatalogAdmin = "mdm_aprobar_servicios.approve",
            TenantsRead = "mdm_ver_inquilinos.view",
            EventsRepublish = "mdm_aprobar_geografia.approve",
        });
    }

    [Theory]
    [InlineData("PartyApprove", PartyUrl + "/suspend", TestJwtIssuer.UpdateScope)]
    [InlineData("GeographyApprove", ImportUrl + "/approve", TestJwtIssuer.GeographyMaintainScope)]
    [InlineData("ServicesApprove", ServiceUrl + "/activation-request/approve", TestJwtIssuer.ServicesMaintainScope)]
    public async Task Con_un_UMS_anterior_basta_configurar_aprobar_con_el_scope_de_gestionar(string key, string url, string maintain)
    {
        var maintainer = new Principal(maintain, TestJwtIssuer.InternalTenant.ToString());
        await using var configured = _factory.WithWebHostBuilder(b => b.UseSetting("Authorization:Scopes:" + key, maintain));

        using var byDefault = await SendAsync("POST", url, maintainer);
        using var client = configured.CreateClient();
        using var request = RequestFor("POST", url, maintainer);
        using var fallback = await client.SendAsync(request, TestContext.Current.CancellationToken);

        byDefault.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        fallback.StatusCode.Should().NotBe(HttpStatusCode.Forbidden).And.NotBe(HttpStatusCode.Unauthorized);
    }

    /// <summary>La web esconde el botón de aprobar, así que el aviso sale en cualquier petición del responsable, no al denegar.</summary>
    [Theory]
    [InlineData("RESPONSABLE_MDM", "", 3)]
    [InlineData("RESPONSABLE_MDM", TestJwtIssuer.ServicesApproveScope, 2)]
    [InlineData("RESPONSABLE_MDM", TestJwtIssuer.ServicesApproveScope + " " + TestJwtIssuer.GeographyApproveScope, 1)]
    [InlineData("RESPONSABLE_MDM", TestJwtIssuer.ServicesApproveScope + " " + TestJwtIssuer.GeographyApproveScope + " " + TestJwtIssuer.PartyApproveScope, 0)]
    [InlineData("ANALISTA_DATOS_MAESTROS", "", 0)]
    public async Task Si_UMS_aun_no_deja_aprobar_al_responsable_se_avisa_una_vez_por_area(string role, string approvals, int warnings)
    {
        using var logs = new CapturingLoggerProvider();
        await using var api = _factory.WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddLogging(l => l.AddProvider(logs))));
        using var client = api.CreateClient();
        var scopes = string.Join(' ', TestJwtIssuer.ReadScope, TestJwtIssuer.ManageScope, TestJwtIssuer.GeographyMaintainScope, TestJwtIssuer.ServicesMaintainScope, approvals);
        for (var i = 0; i < 2; i++)
        {
            using var request = RequestFor("GET", SystemsUrl, new Principal(scopes) { Role = role });
            using var response = await client.SendAsync(request, TestContext.Current.CancellationToken);
            response.StatusCode.Should().NotBe(HttpStatusCode.Forbidden);
        }

        logs.Entries.Where(e => e.EventId.Id == 4031).Should().HaveCount(warnings);
    }

    private async Task<HttpResponseMessage> SendAsync(string method, string url, Principal principal)
    {
        using var client = _factory.CreateClient();
        using var request = RequestFor(method, url, principal);
        return await client.SendAsync(request, TestContext.Current.CancellationToken);
    }

    private static HttpRequestMessage RequestFor(string method, string url, Principal principal)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), new Uri(url, UriKind.Relative));
        // Uno por petición: el cupo por minuto es de cada usuario, y aquí hay más casos que cupo.
        request.Headers.Add(TestAuthHandler.SubjectHeader, $"usuario-de-prueba-{Guid.NewGuid():N}");
        request.Headers.Add(TestAuthHandler.ScopesHeader, principal.Scopes);
        if (principal.Tenant is not null)
        {
            request.Headers.Add(TestAuthHandler.TenantHeader, principal.Tenant);
        }

        if (principal.Role is not null)
        {
            request.Headers.Add(TestAuthHandler.RoleHeader, principal.Role);
        }

        return request;
    }

    /// <summary>Scopes separados por espacios y tenant (un valor que no es GUID: sin tenant válido; nulo: el A).</summary>
    private sealed record Principal(string Scopes, string? Tenant = null)
    {
        /// <summary>Rol en UMS: la API no autoriza con él.</summary>
        public string? Role { get; init; }
    }
}

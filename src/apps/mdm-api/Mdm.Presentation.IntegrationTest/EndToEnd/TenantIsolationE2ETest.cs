using System.Net;
using FluentAssertions;
using Mdm.Infrastructure.Persistence.Records;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// Aislamiento entre tenants extremo a extremo (MDM-SEC-01, KIT-TEN-01/02/04): un portador válido del tenant B,
/// con todos los scopes, no lista, no lee, no modifica, no suspende ni archiva los socios y sedes del
/// tenant A (404, como si no existieran), y A queda intacto.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class TenantIsolationE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private string TokenOfB => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.TenantB.ToString(), Subject = "adversario-b" });

    private async Task<(Partner Partner, Guid Site)> SeedInTenantAAsync()
    {
        var partner = await CreatePartnerAsync();
        return (partner, await AddSiteAsync(partner, "S1"));
    }

    [Fact]
    public async Task B_no_ve_los_socios_de_A_en_el_listado_ni_por_busqueda()
    {
        RequireApi();
        var (partner, _) = await SeedInTenantAAsync();

        using var asB = await SendAsync(new Call(HttpMethod.Get, $"{PartiesUrl}?page=1&pageSize=100&search={partner.Code}") { Token = TokenOfB });
        using var asA = await SendAsync(new Call(HttpMethod.Get, $"{PartiesUrl}?page=1&pageSize=100&search={partner.Code}"));

        asB.StatusCode.Should().Be(HttpStatusCode.OK);
        (await JsonOf(asB)).GetProperty("totalCount").GetInt32().Should().Be(0);
        (await JsonOf(asA)).GetProperty("totalCount").GetInt32().Should().Be(1);
    }

    [Fact]
    public async Task B_no_lee_el_socio_ni_las_sedes_de_A()
    {
        RequireApi();
        var (partner, site) = await SeedInTenantAAsync();

        foreach (var url in new[] { partner.Url, partner.SitesUrl, $"{partner.SitesUrl}/{site}" })
        {
            using var response = await SendAsync(new Call(HttpMethod.Get, url) { Token = TokenOfB });
            await ShouldBeProblemAsync(response, HttpStatusCode.NotFound, "common.not_found");
        }
    }

    [Fact]
    public async Task B_no_cambia_el_socio_ni_sus_sedes_aunque_conozca_su_etag()
    {
        RequireApi();
        var (partner, site) = await SeedInTenantAAsync();
        Step[] attempts =
        [
            new(HttpMethod.Put, string.Empty, new { legalName = "Renombrado por B" }),
            new(HttpMethod.Post, "/suspend"),
            new(HttpMethod.Delete, string.Empty),
            new(HttpMethod.Post, "/establishments", SiteBody("B1")),
            new(HttpMethod.Put, $"/establishments/{site}", SiteBody("S1", "Renombrada")),
            new(HttpMethod.Post, $"/establishments/{site}/deactivate"),
            new(HttpMethod.Delete, $"/establishments/{site}"),
        ];

        foreach (var (method, suffix, body) in attempts)
        {
            using var response = await SendAsync(new Call(method, partner.Url + suffix) { Token = TokenOfB, IfMatch = Quote(partner.Version), Body = body });
            await ShouldBeProblemAsync(response, HttpStatusCode.NotFound, "common.not_found");
        }

        var stored = (await StoredPartyAsync(partner.Id))!;
        stored.LegalName.Should().Be("Compañía " + partner.Code);
        stored.Version.Should().Be(partner.Version, "ninguna escritura de B avanzó la versión");
        stored.TenantId.Should().Be(TestJwtIssuer.TenantA);
        stored.Establishments.Should().ContainSingle().Which.Should().Match<EstablishmentRecord>(e => e.Name == "Sede S1" && e.IsActive && !e.IsClosed);
        (await AuditTrailOfAsync(partner)).Should().HaveCount(2).And.OnlyContain(a => a.TenantId == TestJwtIssuer.TenantA);
    }

    [Fact]
    public async Task Lo_que_crea_B_es_de_B_y_A_no_lo_ve()
    {
        RequireApi();

        using var created = await SendAsync(new Call(HttpMethod.Post, PartiesUrl) { Token = TokenOfB, Body = PartyBody(NewCode("B"), NewRuc()) });
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var id = (await JsonOf(created)).GetProperty("id").GetGuid();
        using var asA = await SendAsync(new Call(HttpMethod.Get, $"{PartiesUrl}/{id}"));

        (await StoredPartyAsync(id))!.TenantId.Should().Be(TestJwtIssuer.TenantB);
        asA.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Portador_valido_sin_tenant_no_recibe_datos_de_nadie()
    {
        RequireApi();
        await SeedInTenantAAsync();

        using var response = await SendAsync(new Call(HttpMethod.Get, PartiesUrl) { Token = Fixture.Issue(new TokenSpec { TenantClaim = null }) });

        await ShouldBeProblemAsync(response, HttpStatusCode.Forbidden, "auth.forbidden");
    }
}

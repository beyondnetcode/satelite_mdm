using System.Net;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// Extremo a extremo, el tenant es el único segmentador (decisión del propietario 2026-12-18, deja sin efecto
/// D-058): la cabecera <c>X-Branch-Id</c> se ignora; con ella se ve y se modifica todo el tenant, igual que sin
/// ella, y nunca abre otro tenant.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class BranchHeaderIgnoredE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private string TokenOfB => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.TenantB.ToString(), Subject = "adversario-b" });

    private async Task<(Partner Partner, Guid S1, Guid S2)> SeedAsync()
    {
        var partner = await CreatePartnerAsync();
        var s1 = await AddSiteAsync(partner, "S1");
        var s2 = await AddSiteAsync(partner, "S2");
        return (partner, s1, s2);
    }

    private static async Task<IReadOnlyList<Guid>> SiteIdsOf(HttpResponseMessage response)
    {
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await JsonOf(response)).GetProperty("items").EnumerateArray().Select(b => b.GetProperty("id").GetGuid()).ToList();
    }

    [Fact]
    public async Task Con_cabecera_de_sede_se_ven_todas_las_sedes_del_tenant()
    {
        RequireApi();
        var (partner, s1, s2) = await SeedAsync();

        using var without = await SendAsync(new Call(HttpMethod.Get, partner.SitesUrl));
        using var with = await SendAsync(new Call(HttpMethod.Get, partner.SitesUrl) { Branch = s1.ToString() });
        using var invalid = await SendAsync(new Call(HttpMethod.Get, partner.SitesUrl) { Branch = "sede-lima" });
        using var getS2 = await SendAsync(new Call(HttpMethod.Get, $"{partner.SitesUrl}/{s2}") { Branch = s1.ToString() });

        (await SiteIdsOf(without)).Should().BeEquivalentTo([s1, s2]);
        (await SiteIdsOf(with)).Should().BeEquivalentTo(await SiteIdsOf(without));
        (await SiteIdsOf(invalid)).Should().BeEquivalentTo([s1, s2]);
        getS2.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Con_cabecera_de_otra_sede_la_mutacion_se_aplica()
    {
        RequireApi();
        var (partner, s1, s2) = await SeedAsync();

        using var rename = await SendAsync(new Call(HttpMethod.Put, $"{partner.SitesUrl}/{s2}")
        {
            Body = SiteBody("S2", "Renombrada con cabecera S1"), IfMatch = Quote(partner.Version), Branch = s1.ToString(),
        });

        rename.StatusCode.Should().Be(HttpStatusCode.NoContent, await rename.Content.ReadAsStringAsync(Ct));
        (await StoredPartyAsync(partner.Id))!.Establishments.Single(b => b.Id == s2).Name.Should().Be("Renombrada con cabecera S1");
    }

    [Fact]
    public async Task La_cabecera_no_abre_otro_tenant()
    {
        RequireApi();
        var (partner, s1, _) = await SeedAsync();

        using var foreign = await SendAsync(new Call(HttpMethod.Get, partner.SitesUrl) { Token = TokenOfB, Branch = s1.ToString() });

        foreign.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}

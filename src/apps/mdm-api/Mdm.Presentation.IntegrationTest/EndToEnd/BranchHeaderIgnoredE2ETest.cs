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

    private async Task<(Org Org, Guid S1, Guid S2)> SeedAsync()
    {
        var org = await CreateTenantAsync();
        var s1 = await AddBranchAsync(org, "S1");
        var s2 = await AddBranchAsync(org, "S2");
        return (org, s1, s2);
    }

    private static async Task<IReadOnlyList<Guid>> BranchIdsOf(HttpResponseMessage response)
    {
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await JsonOf(response)).EnumerateArray().Select(b => b.GetProperty("id").GetGuid()).ToList();
    }

    [Fact]
    public async Task Con_cabecera_de_sede_se_ven_todas_las_sedes_del_tenant()
    {
        RequireApi();
        var (org, s1, s2) = await SeedAsync();

        using var without = await SendAsync(new Call(HttpMethod.Get, org.BranchesUrl));
        using var with = await SendAsync(new Call(HttpMethod.Get, org.BranchesUrl) { Branch = s1.ToString() });
        using var invalid = await SendAsync(new Call(HttpMethod.Get, org.BranchesUrl) { Branch = "sede-lima" });
        using var getS2 = await SendAsync(new Call(HttpMethod.Get, $"{org.BranchesUrl}/{s2}") { Branch = s1.ToString() });

        (await BranchIdsOf(without)).Should().BeEquivalentTo([s1, s2]);
        (await BranchIdsOf(with)).Should().BeEquivalentTo(await BranchIdsOf(without));
        (await BranchIdsOf(invalid)).Should().BeEquivalentTo([s1, s2]);
        getS2.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Con_cabecera_de_otra_sede_la_mutacion_se_aplica()
    {
        RequireApi();
        var (org, s1, s2) = await SeedAsync();

        using var rename = await SendAsync(new Call(HttpMethod.Put, $"{org.BranchesUrl}/{s2}")
        {
            Body = new { name = "Renombrada con cabecera S1" }, IfMatch = Quote(org.Version), Branch = s1.ToString(),
        });

        rename.StatusCode.Should().Be(HttpStatusCode.NoContent, await rename.Content.ReadAsStringAsync(Ct));
        (await StoredTenantAsync(org.Id))!.Branches.Single(b => b.Id == s2).Name.Should().Be("Renombrada con cabecera S1");
    }

    [Fact]
    public async Task La_cabecera_no_abre_otro_tenant()
    {
        RequireApi();
        var (org, s1, _) = await SeedAsync();

        using var foreign = await SendAsync(new Call(HttpMethod.Get, org.BranchesUrl) { Token = TokenOfB, Branch = s1.ToString() });

        foreign.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}

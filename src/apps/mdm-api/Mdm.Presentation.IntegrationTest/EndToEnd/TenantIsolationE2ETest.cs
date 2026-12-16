using System.Net;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// Aislamiento entre tenants extremo a extremo (MDM-SEC-01, KIT-TEN-01/02/04): un portador válido del tenant B,
/// con todos los scopes, no lista, no lee, no modifica, no suspende ni archiva las organizaciones y sedes del
/// tenant A (404, como si no existieran), no cuelga hijos de su jerarquía (MDM-SEC-02) y A queda intacto.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class TenantIsolationE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private string TokenOfB => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.TenantB.ToString(), Subject = "adversario-b" });

    private async Task<(Org Org, Guid Branch)> SeedInTenantAAsync()
    {
        var org = await CreateTenantAsync(companyReference: "2" + Unique[..9].Replace('A', '1'));
        var branch = await AddBranchAsync(org, "S1");
        return (org, branch);
    }

    [Fact]
    public async Task B_no_ve_las_organizaciones_de_A_en_el_listado_ni_por_busqueda()
    {
        RequireApi();
        var (org, _) = await SeedInTenantAAsync();

        using var asB = await SendAsync(new Call(HttpMethod.Get, $"{TenantsUrl}?pageSize=100&search={org.Code}") { Token = TokenOfB });
        using var asA = await SendAsync(new Call(HttpMethod.Get, $"{TenantsUrl}?pageSize=100&search={org.Code}"));

        asB.StatusCode.Should().Be(HttpStatusCode.OK);
        (await JsonOf(asB)).GetProperty("totalCount").GetInt32().Should().Be(0);
        (await JsonOf(asA)).GetProperty("totalCount").GetInt32().Should().Be(1);
    }

    [Fact]
    public async Task B_no_lee_la_organizacion_ni_las_sedes_de_A()
    {
        RequireApi();
        var (org, branch) = await SeedInTenantAAsync();

        using var tenant = await SendAsync(new Call(HttpMethod.Get, org.Url) { Token = TokenOfB });
        using var branches = await SendAsync(new Call(HttpMethod.Get, org.BranchesUrl) { Token = TokenOfB });
        using var oneBranch = await SendAsync(new Call(HttpMethod.Get, $"{org.BranchesUrl}/{branch}") { Token = TokenOfB });

        await ShouldBeProblemAsync(tenant, HttpStatusCode.NotFound, "common.not_found");
        branches.StatusCode.Should().Be(HttpStatusCode.NotFound);
        oneBranch.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task B_no_modifica_suspende_ni_archiva_la_organizacion_de_A_aunque_conozca_su_etag()
    {
        RequireApi();
        var (org, _) = await SeedInTenantAAsync();
        var etag = Quote(org.Version);

        using var update = await SendAsync(new Call(HttpMethod.Put, org.Url)
        {
            Token = TokenOfB, IfMatch = etag, Body = new { name = "Renombrada por B", organizationType = "CLIENT" },
        });
        using var suspend = await SendAsync(new Call(HttpMethod.Post, org.Url + "/suspend") { Token = TokenOfB, IfMatch = etag });
        using var archive = await SendAsync(new Call(HttpMethod.Delete, org.Url) { Token = TokenOfB, IfMatch = etag });

        await ShouldBeProblemAsync(update, HttpStatusCode.NotFound, "common.not_found");
        await ShouldBeProblemAsync(suspend, HttpStatusCode.NotFound, "common.not_found");
        await ShouldBeProblemAsync(archive, HttpStatusCode.NotFound, "common.not_found");
        var stored = await StoredTenantAsync(org.Id);
        stored!.Name.Should().Be("Organización " + org.Code);
        stored.Version.Should().Be(org.Version, "ninguna escritura de B avanzó la versión");
        stored.OwnerTenantId.Should().Be(TestJwtIssuer.TenantA);
    }

    [Fact]
    public async Task B_no_da_de_alta_modifica_ni_cierra_sedes_de_A()
    {
        RequireApi();
        var (org, branch) = await SeedInTenantAAsync();
        var etag = Quote(org.Version);

        using var add = await SendAsync(new Call(HttpMethod.Post, org.BranchesUrl) { Token = TokenOfB, IfMatch = etag, Body = new { code = "B1", name = "Sede de B" } });
        using var rename = await SendAsync(new Call(HttpMethod.Put, $"{org.BranchesUrl}/{branch}") { Token = TokenOfB, IfMatch = etag, Body = new { name = "Renombrada" } });
        using var deactivate = await SendAsync(new Call(HttpMethod.Post, $"{org.BranchesUrl}/{branch}/deactivate") { Token = TokenOfB, IfMatch = etag });
        using var close = await SendAsync(new Call(HttpMethod.Delete, $"{org.BranchesUrl}/{branch}") { Token = TokenOfB, IfMatch = etag });

        foreach (var response in new[] { add, rename, deactivate, close })
        {
            response.StatusCode.Should().Be(HttpStatusCode.NotFound, await response.Content.ReadAsStringAsync(Ct));
        }

        var stored = await StoredTenantAsync(org.Id);
        stored!.Branches.Should().ContainSingle().Which.Should().Match<Mdm.Infrastructure.Persistence.Records.TenantBranchRecord>(
            b => b.Name == "Sede S1" && b.IsActive && !b.IsClosed);
        (await AuditTrailOfAsync(org)).Should().OnlyContain(a => a.OwnerTenantId == TestJwtIssuer.TenantA);
    }

    [Fact]
    public async Task B_no_cuelga_una_organizacion_de_la_jerarquia_de_A()
    {
        RequireApi();
        var (parent, _) = await SeedInTenantAAsync();

        using var response = await SendAsync(new Call(HttpMethod.Post, TenantsUrl)
        {
            Token = TokenOfB,
            Body = new { code = NewCode("H"), name = "Hija falsa", organizationType = "CLIENT", parentTenantId = parent.Id },
        });

        await ShouldBeProblemAsync(response, HttpStatusCode.BadRequest, "tenant.parent_not_found");
    }

    [Fact]
    public async Task Lo_que_crea_B_es_de_B_y_A_no_lo_ve()
    {
        RequireApi();
        var code = NewCode("B");

        using var created = await SendAsync(new Call(HttpMethod.Post, TenantsUrl)
        {
            Token = TokenOfB, Body = new { code, name = "Organización de B", organizationType = "CLIENT" },
        });
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var id = (await JsonOf(created)).GetProperty("id").GetGuid();
        using var asA = await SendAsync(new Call(HttpMethod.Get, $"{TenantsUrl}/{id}"));

        (await StoredTenantAsync(id))!.OwnerTenantId.Should().Be(TestJwtIssuer.TenantB);
        asA.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Portador_valido_sin_tenant_no_recibe_datos_de_nadie()
    {
        RequireApi();
        await SeedInTenantAAsync();

        using var response = await SendAsync(new Call(HttpMethod.Get, TenantsUrl) { Token = Fixture.Issue(new TokenSpec { TenantClaim = null }) });

        await ShouldBeProblemAsync(response, HttpStatusCode.Forbidden, "auth.forbidden");
    }
}

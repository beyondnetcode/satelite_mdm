using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// Filtro opcional por sede (<c>X-Branch-Id</c>) extremo a extremo, sumado al de tenant: sin cabecera se ve todo
/// el tenant; con sede, solo esa; la sede de otro tenant es 403 sin revelar que existe; un GUID inválido es 400;
/// una mutación sobre otra sede del mismo tenant es 404, como si no existiera, y no la toca; la organización y
/// el alta de sede no se acotan.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class BranchScopeE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private string TokenOfB => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.TenantB.ToString(), Subject = "adversario-b" });

    private async Task<(Org Org, Guid S1, Guid S2)> SeedAsync()
    {
        var org = await CreateTenantAsync();
        var s1 = await AddBranchAsync(org, "S1");
        var s2 = await AddBranchAsync(org, "S2");
        return (org, s1, s2);
    }

    /// <summary>Escritura con el <c>If-Match</c> vigente y una sede seleccionada; adopta el ETag si tiene éxito.</summary>
    private async Task<HttpResponseMessage> WriteWithBranchAsync(Org org, Step step, Guid branch)
    {
        var response = await SendAsync(new Call(step.Method, org.Url + step.Suffix)
        {
            Body = step.Body, IfMatch = Quote(org.Version), Branch = branch.ToString(),
        });
        if (response.IsSuccessStatusCode)
        {
            org.Version = VersionOf(response);
        }

        return response;
    }

    private static async Task<IReadOnlyList<Guid>> BranchIdsOf(HttpResponseMessage response)
    {
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await JsonOf(response)).EnumerateArray().Select(b => b.GetProperty("id").GetGuid()).ToList();
    }

    [Fact]
    public async Task Sin_cabecera_se_ven_todas_las_sedes_y_con_sede_solo_esa()
    {
        RequireApi();
        var (org, s1, s2) = await SeedAsync();

        using var all = await SendAsync(new Call(HttpMethod.Get, org.BranchesUrl));
        using var onlyS1 = await SendAsync(new Call(HttpMethod.Get, org.BranchesUrl) { Branch = s1.ToString() });
        using var getS1 = await SendAsync(new Call(HttpMethod.Get, $"{org.BranchesUrl}/{s1}") { Branch = s1.ToString() });
        using var getS2 = await SendAsync(new Call(HttpMethod.Get, $"{org.BranchesUrl}/{s2}") { Branch = s1.ToString() });

        (await BranchIdsOf(all)).Should().BeEquivalentTo([s1, s2]);
        (await BranchIdsOf(onlyS1)).Should().Equal(s1);
        getS1.StatusCode.Should().Be(HttpStatusCode.OK);
        await ShouldBeProblemAsync(getS2, HttpStatusCode.NotFound, "common.not_found");
    }

    [Fact]
    public async Task La_organizacion_se_sigue_filtrando_solo_por_tenant()
    {
        RequireApi();
        var (org, s1, _) = await SeedAsync();

        using var tenant = await SendAsync(new Call(HttpMethod.Get, org.Url) { Branch = s1.ToString() });
        using var list = await SendAsync(new Call(HttpMethod.Get, $"{TenantsUrl}?search={org.Code}") { Branch = s1.ToString() });

        tenant.StatusCode.Should().Be(HttpStatusCode.OK);
        (await JsonOf(list)).GetProperty("totalCount").GetInt32().Should().Be(1);
    }

    [Fact]
    public async Task La_sede_de_otro_tenant_responde_403_igual_que_una_inexistente()
    {
        RequireApi();
        var (org, s1, _) = await SeedAsync();

        using var foreign = await SendAsync(new Call(HttpMethod.Get, TenantsUrl) { Token = TokenOfB, Branch = s1.ToString() });
        using var unknown = await SendAsync(new Call(HttpMethod.Get, TenantsUrl) { Token = TokenOfB, Branch = Guid.NewGuid().ToString() });
        using var foreignWrite = await SendAsync(new Call(HttpMethod.Put, $"{org.BranchesUrl}/{s1}")
        {
            Token = TokenOfB, Branch = s1.ToString(), IfMatch = Quote(org.Version), Body = new { name = "Renombrada por B" },
        });

        await ShouldBeProblemAsync(foreign, HttpStatusCode.Forbidden, "auth.branch_forbidden");
        await ShouldBeProblemAsync(unknown, HttpStatusCode.Forbidden, "auth.branch_forbidden");
        await ShouldBeProblemAsync(foreignWrite, HttpStatusCode.Forbidden, "auth.branch_forbidden");
        var foreignBody = await JsonOf(foreign);
        var unknownBody = await JsonOf(unknown);
        foreignBody.GetProperty("detail").GetString().Should().Be(unknownBody.GetProperty("detail").GetString(), "no revela si la sede existe en otro tenant");
        (await StoredTenantAsync(org.Id))!.Branches.Should().OnlyContain(b => b.Name.StartsWith("Sede ", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Guid_invalido_responde_400()
    {
        RequireApi();
        var (org, _, _) = await SeedAsync();

        using var response = await SendAsync(new Call(HttpMethod.Get, org.BranchesUrl) { Branch = "sede-lima" });

        await ShouldBeProblemAsync(response, HttpStatusCode.BadRequest, "validation.failed");
    }

    [Fact]
    public async Task Una_mutacion_sobre_otra_sede_responde_404_y_no_la_toca()
    {
        RequireApi();
        var (org, s1, s2) = await SeedAsync();
        var version = org.Version;

        using var rename = await WriteWithBranchAsync(org, new Step(HttpMethod.Put, $"/branches/{s2}", new { name = "Renombrada desde S1" }), s1);
        using var deactivate = await WriteWithBranchAsync(org, new Step(HttpMethod.Post, $"/branches/{s2}/deactivate"), s1);
        using var close = await WriteWithBranchAsync(org, new Step(HttpMethod.Delete, $"/branches/{s2}"), s1);

        await ShouldBeProblemAsync(rename, HttpStatusCode.NotFound, "common.not_found");
        await ShouldBeProblemAsync(deactivate, HttpStatusCode.NotFound, "common.not_found");
        await ShouldBeProblemAsync(close, HttpStatusCode.NotFound, "common.not_found");
        var stored = await StoredTenantAsync(org.Id);
        stored!.Version.Should().Be(version, "ninguna escritura sobre otra sede avanzó la versión");
        stored.Branches.Single(b => b.Id == s2).Should().Match<Mdm.Infrastructure.Persistence.Records.TenantBranchRecord>(
            b => b.Name == "Sede S2" && b.IsActive && !b.IsClosed);
    }

    [Fact]
    public async Task Con_sede_seleccionada_se_modifican_la_propia_la_organizacion_y_se_dan_altas()
    {
        RequireApi();
        var (org, s1, s2) = await SeedAsync();

        using var rename = await WriteWithBranchAsync(org, new Step(HttpMethod.Put, $"/branches/{s1}", new { name = "Sede S1 renombrada" }), s1);
        using var updateOrg = await WriteWithBranchAsync(org, new Step(HttpMethod.Put, string.Empty, new { name = "Renombrada con sede", organizationType = "CLIENT" }), s1);
        using var add = await WriteWithBranchAsync(org, new Step(HttpMethod.Post, "/branches", new { code = "S3", name = "Sede S3" }), s1);

        rename.StatusCode.Should().Be(HttpStatusCode.NoContent, await rename.Content.ReadAsStringAsync(Ct));
        updateOrg.StatusCode.Should().Be(HttpStatusCode.NoContent, await updateOrg.Content.ReadAsStringAsync(Ct));
        add.StatusCode.Should().Be(HttpStatusCode.Created, await add.Content.ReadAsStringAsync(Ct));
        var stored = await StoredTenantAsync(org.Id);
        stored!.Name.Should().Be("Renombrada con sede");
        stored.Branches.Should().HaveCount(3);
        stored.Branches.Single(b => b.Id == s1).Name.Should().Be("Sede S1 renombrada");
        stored.Branches.Single(b => b.Id == s2).Name.Should().Be("Sede S2");
        (await AuditTrailOfAsync(org)).Should().Contain(a => a.Action == "branch.updated" && a.BranchId == s1);
    }

    [Fact]
    public async Task Con_sede_seleccionada_suspender_respeta_las_sedes_activas_que_no_se_ven()
    {
        RequireApi();
        var (org, s1, _) = await SeedAsync();
        await ActAsync(org, new Step(HttpMethod.Post, $"/branches/{s1}/deactivate"));

        using var suspend = await WriteWithBranchAsync(org, new Step(HttpMethod.Post, "/suspend"), s1);

        await ShouldBeProblemAsync(suspend, HttpStatusCode.Conflict, "tenant.has_active_branches");
    }
}

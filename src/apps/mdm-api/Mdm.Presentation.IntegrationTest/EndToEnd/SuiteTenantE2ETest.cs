using System.Net;
using System.Text.Json;
using Doukast.Tenancy.Projection;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>P-35 y P-36 (D-082): el tenant interno ve todos los de la suite; un cliente, solo el suyo.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class SuiteTenantE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Url = "/api/v1/suite-tenants";

    [Fact]
    public async Task Un_cliente_solo_ve_su_tenant_aunque_busque_o_pida_otro()
    {
        RequireApi();

        var items = await ItemsAsync(Url + "?limit=200", TestJwtIssuer.TenantA);
        items.Should().ContainSingle().Which.GetProperty("id").GetGuid().Should().Be(TestJwtIssuer.TenantA);
        items[0].GetProperty("isOwn").GetBoolean().Should().BeTrue();
        (await ItemsAsync(Url + "?search=" + TestJwtIssuer.TenantB, TestJwtIssuer.TenantA)).Should().BeEmpty();

        using var own = await GetAsync($"{Url}/{TestJwtIssuer.TenantA}", TestJwtIssuer.TenantA);
        own.StatusCode.Should().Be(HttpStatusCode.OK);
        using var other = await GetAsync($"{Url}/{TestJwtIssuer.TenantB}", TestJwtIssuer.TenantA);
        await ShouldBeProblemAsync(other, HttpStatusCode.NotFound, "common.not_found");
    }

    [Fact]
    public async Task El_tenant_interno_los_ve_todos_por_paginas_y_los_eliminados_solo_si_los_pide()
    {
        RequireApi();
        var (active, deleted) = (Guid.NewGuid(), Guid.NewGuid());
        await Fixture.ProjectTenantAsync(active, TenantStatuses.Active, "UMS");
        await Fixture.ProjectTenantAsync(deleted, TenantStatuses.Deleted);

        var ids = new List<Guid>();
        string? cursor = null;
        do
        {
            using var response = await GetAsync($"{Url}?limit=2&cursor={cursor}", TestJwtIssuer.InternalTenant);
            var page = await JsonOf(response);
            ids.AddRange(page.GetProperty("items").EnumerateArray().Select(t => t.GetProperty("id").GetGuid()));
            cursor = page.GetProperty("nextCursor").GetString();
        }
        while (cursor is not null);

        ids.Should().OnlyHaveUniqueItems().And.Contain([TestJwtIssuer.TenantA, TestJwtIssuer.TenantB, TestJwtIssuer.InternalTenant, active]).And.NotContain(deleted);
        (await ItemsAsync(Url + "?status=DELETED&limit=200", TestJwtIssuer.InternalTenant)).Select(t => t.GetProperty("id").GetGuid()).Should().Contain(deleted);

        using var one = await GetAsync($"{Url}/{active}", TestJwtIssuer.InternalTenant);
        var read = await JsonOf(one);
        read.GetProperty("hasMdm").GetBoolean().Should().BeFalse();
        read.GetProperty("isOwn").GetBoolean().Should().BeFalse();
    }

    [Theory]
    [InlineData("?status=OTRO", "validation.status_invalid")]
    [InlineData("?limit=x", "validation.limit_invalid")]
    [InlineData("?cursor=x", "validation.cursor_invalid")]
    public async Task Un_filtro_ilegible_es_400(string query, string code)
    {
        RequireApi();

        using var response = await GetAsync(Url + query, TestJwtIssuer.TenantA);

        await ShouldBeProblemAsync(response, HttpStatusCode.BadRequest, "validation.failed");
        (await response.Content.ReadAsStringAsync(Ct)).Should().Contain(code);
    }

    private Task<HttpResponseMessage> GetAsync(string url, Guid tenant) =>
        SendAsync(new Call(HttpMethod.Get, url) { Token = Fixture.Issue(new TokenSpec { TenantClaim = tenant.ToString() }) });

    private async Task<List<JsonElement>> ItemsAsync(string url, Guid tenant)
    {
        using var response = await GetAsync(url, tenant);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return [.. (await JsonOf(response)).GetProperty("items").EnumerateArray()];
    }
}

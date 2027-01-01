using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Mantenimiento de las categorías de servicio (SC-01 y SC-06 a SC-10 de API-MDM-004, D-110) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class ServiceCategoryE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Root = "/api/v1/catalogs/service-categories";

    private string InternalToken => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.InternalTenant.ToString() });

    private Call Post(object body) => new(HttpMethod.Post, Root) { Body = body, Token = InternalToken };

    private Call Put(string code, long version, object body) => new(HttpMethod.Put, $"{Root}/{code}") { Body = body, IfMatch = Quote(version), Token = InternalToken };

    private Call Act(string action, long version) => new(HttpMethod.Post, $"{Root}/{action}") { IfMatch = Quote(version), Token = InternalToken };

    private async Task CreateAsync(string code)
    {
        using var response = await SendAsync(Post(new { code, name = "Prueba" }));
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        response.Headers.Location!.ToString().Should().EndWith($"{Root}/{code}");
        VersionOf(response).Should().Be(1);
    }

    private async Task<long> WrittenAsync(Call call)
    {
        using var response = await SendAsync(call);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
        return VersionOf(response);
    }

    private async Task RejectedAsync(Call call, HttpStatusCode status, string code)
    {
        using var response = await SendAsync(call);
        await ShouldBeProblemAsync(response, status, code);
    }

    private async Task<JsonElement> ReadAsync(string code)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, $"{Root}/{code}"));
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return await JsonOf(response);
    }

    [Fact]
    public async Task Una_categoria_nace_desactivada_se_corrige_y_se_activa()
    {
        RequireApi();
        await CreateAsync("INSPECTION");
        (await ReadAsync("INSPECTION")).GetProperty("isActive").GetBoolean().Should().BeFalse();
        (await ListedAsync(string.Empty)).Should().Contain("CUSTOMS").And.NotContain("INSPECTION").And.NotContain("INSURANCE");
        (await ListedAsync("?includeInactive=true")).Should().Contain("INSPECTION").And.Contain("INSURANCE");

        (await WrittenAsync(Put("INSPECTION", 1, new { code = "inspection", name = " Inspección " }))).Should().Be(2);
        (await WrittenAsync(Act("INSPECTION/activate", 2))).Should().Be(3);
        var changed = await ReadAsync("INSPECTION");
        (changed.GetProperty("name").GetString(), changed.GetProperty("isActive").GetBoolean()).Should().Be(("Inspección", true));
        (await WrittenAsync(Act("INSPECTION/deactivate", 3))).Should().Be(4);

        using var scope = Fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        var id = (await context.ServiceCategories.SingleAsync(c => c.Code == "INSPECTION", Ct)).Id;
        var trail = await context.AuditEntries.IgnoreQueryFilters().Where(a => a.OrganizationId == id).OrderBy(a => a.OccurredAt).Select(a => a.Action).ToListAsync(Ct);
        trail.Should().Equal("service_category.registered", "service_category.changed", "service_category.activated", "service_category.deactivated");
    }

    [Fact]
    public async Task Cada_error_llega_con_su_estado_y_en_su_orden()
    {
        RequireApi();
        await CreateAsync("SAMPLING");

        await RejectedAsync(Post(new { code = "sampling", name = "Otra" }), HttpStatusCode.Conflict, "service_category.code_not_unique");
        await RejectedAsync(Post(new { code = "1A", name = "Otra" }), HttpStatusCode.UnprocessableEntity, "service_category.code_invalid");
        await RejectedAsync(Post(new { code = "OTHER_ONE" }), HttpStatusCode.BadRequest, "validation.failed");
        await RejectedAsync(Put("NO_EXISTE", 1, new { name = "Otra" }), HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(Put("SAMPLING", 9, new { code = "OTHER", name = "Otra" }), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(Put("SAMPLING", 1, new { code = "OTHER", name = "Otra" }), HttpStatusCode.UnprocessableEntity, "service_category.code_immutable");
        await RejectedAsync(Act("SAMPLING/deactivate", 1), HttpStatusCode.Conflict, "service_category.already_inactive");
        await RejectedAsync(new Call(HttpMethod.Post, Root + "/SAMPLING/activate") { Token = InternalToken }, HttpStatusCode.PreconditionRequired, "precondition.required");
        await RejectedAsync(new Call(HttpMethod.Get, Root + "?includeInactive=tal-vez"), HttpStatusCode.BadRequest, "validation.failed");
    }

    [Fact]
    public async Task Un_tenant_cliente_las_lee_pero_no_las_cambia_aunque_tenga_el_scope()
    {
        RequireApi();

        (await ReadAsync("CUSTOMS")).GetProperty("name").GetString().Should().Be("Aduanas");
        await RejectedAsync(new Call(HttpMethod.Post, Root) { Body = new { code = "TOWING", name = "Remolque" } }, HttpStatusCode.Forbidden, "auth.forbidden");
        await RejectedAsync(new Call(HttpMethod.Put, Root + "/CUSTOMS") { Body = new { name = "X" }, IfMatch = Quote(1) }, HttpStatusCode.Forbidden, "auth.forbidden");
    }

    private async Task<IReadOnlyList<string?>> ListedAsync(string query)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, Root + query));
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return [.. (await JsonOf(response)).GetProperty("items").EnumerateArray().Select(i => i.GetProperty("code").GetString())];
    }
}

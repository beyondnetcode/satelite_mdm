using System.Net;
using Doukast.Tenancy.Projection;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// MDM obedece el estado del tenant en SSM (D-033; AA-SSM-005, incremento 5): con un portador válido y todos los scopes,
/// un tenant suspendido, cancelado, sin MDM contratado o desconocido para la suite recibe 403
/// <c>tenant-not-operative</c>. Al volver a estar activo, opera de nuevo. Se usa un tenant propio por prueba, para no
/// alterar a A y B, que comparte la colección.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class TenantProjectionE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private readonly Guid _tenant = Guid.NewGuid();

    private string Token => Fixture.Issue(new TokenSpec { TenantClaim = _tenant.ToString(), Subject = "usuario-" + Unique });

    private Task<HttpResponseMessage> ListAsync() => SendAsync(new Call(HttpMethod.Get, $"{PartiesUrl}?search=org") { Token = Token });

    [Fact]
    public async Task Un_tenant_que_la_suite_no_conoce_es_403()
    {
        RequireApi();

        using var response = await ListAsync();

        await ShouldBeProblemAsync(response, HttpStatusCode.Forbidden, TenantProjectionGuard.NotOperativeCode);
    }

    [Fact]
    public async Task Suspendido_en_SSM_es_403_y_reactivado_vuelve_a_operar()
    {
        RequireApi();
        await Fixture.ProjectTenantAsync(_tenant);
        using (var active = await ListAsync())
        {
            active.StatusCode.Should().Be(HttpStatusCode.OK);
        }

        await Fixture.ProjectTenantAsync(_tenant, TenantStatuses.Suspended);
        using (var suspended = await ListAsync())
        {
            await ShouldBeProblemAsync(suspended, HttpStatusCode.Forbidden, TenantProjectionGuard.NotOperativeCode);
        }

        await Fixture.ProjectTenantAsync(_tenant);
        using var reactivated = await ListAsync();
        reactivated.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData(TenantStatuses.Cancelled, "MDM")]
    [InlineData(TenantStatuses.Active, "UMS")]
    public async Task Cancelado_o_sin_MDM_contratado_es_403(string status, string system)
    {
        RequireApi();
        await Fixture.ProjectTenantAsync(_tenant, status, system);

        using var response = await ListAsync();

        await ShouldBeProblemAsync(response, HttpStatusCode.Forbidden, TenantProjectionGuard.NotOperativeCode);
    }

    [Theory]
    [InlineData("en", "Tenant not operative")]
    [InlineData("es", "Tenant no operativo")]
    public async Task El_aviso_va_en_el_idioma_pedido(string language, string title)
    {
        RequireApi();
        Client.DefaultRequestHeaders.AcceptLanguage.ParseAdd(language);

        using var response = await ListAsync();

        await ShouldBeProblemAsync(response, HttpStatusCode.Forbidden, TenantProjectionGuard.NotOperativeCode);
        response.Content.Headers.ContentLanguage.Should().Equal(language);
        (await response.Content.ReadAsStringAsync(Ct)).Should().Contain(title);
    }
}

using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Application;
using Mdm.Application.Common;
using Mdm.Application.Organization.Abstractions;
using Mdm.Presentation.IntegrationTest.Support;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.IntegrationTest.Security;

/// <summary>
/// Filtro de la sede seleccionada, aislado del resto del pipeline: cabecera inválida, 400 sin llegar al
/// endpoint; sin cabecera, pasa; sede del tenant, pasa; sede ausente del tenant, 403 sin llegar al endpoint.
/// </summary>
public sealed class BranchSelectionFilterTest
{
    private static readonly object EndpointResult = new();

    private bool _endpointCalled;

    private async Task<object?> InvokeAsync(string? header)
    {
        var http = new DefaultHttpContext();
        if (header is not null)
        {
            http.Request.Headers[BranchHeader.Name] = header;
        }

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddApplication();
        services.AddSingleton<IHttpContextAccessor>(new HttpContextAccessor { HttpContext = http });
        services.AddScoped<IBranchContext, HttpContextBranchContext>();
        services.AddScoped<ITenantReadStore, FakeTenantReadStore>();
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();
        http.RequestServices = scope.ServiceProvider;

        return await new BranchSelectionFilter().InvokeAsync(
            new DefaultEndpointFilterInvocationContext(http),
            _ =>
            {
                _endpointCalled = true;
                return ValueTask.FromResult<object?>(EndpointResult);
            });
    }

    [Fact]
    public async Task Sin_cabecera_llega_al_endpoint()
    {
        (await InvokeAsync(null)).Should().BeSameAs(EndpointResult);
        _endpointCalled.Should().BeTrue();
    }

    [Fact]
    public async Task Con_una_sede_del_tenant_llega_al_endpoint()
    {
        (await InvokeAsync(FakeTenantReadStore.KnownBranchId.ToString())).Should().BeSameAs(EndpointResult);
        _endpointCalled.Should().BeTrue();
    }

    [Fact]
    public async Task Con_una_cabecera_invalida_responde_400_sin_llegar_al_endpoint()
    {
        var result = await InvokeAsync("no-es-un-guid");

        var problem = result.Should().BeOfType<ProblemHttpResult>().Subject;
        problem.StatusCode.Should().Be(StatusCodes.Status400BadRequest);
        problem.ProblemDetails.Extensions["code"].Should().Be("validation.failed");
        _endpointCalled.Should().BeFalse();
    }

    [Fact]
    public async Task Con_una_sede_ajena_al_tenant_responde_403_sin_llegar_al_endpoint()
    {
        var result = await InvokeAsync(Guid.NewGuid().ToString());

        var problem = result.Should().BeOfType<ProblemHttpResult>().Subject;
        problem.StatusCode.Should().Be(StatusCodes.Status403Forbidden);
        problem.ProblemDetails.Extensions["code"].Should().Be(ApplicationErrors.BranchForbidden);
        _endpointCalled.Should().BeFalse();
    }
}

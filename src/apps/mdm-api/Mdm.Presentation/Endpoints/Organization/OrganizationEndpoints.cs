using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Organization;

/// <summary>
/// Los catorce endpoints del maestro de organización y sede bajo <c>/api/v1</c> (contrato E-01 a E-14). Todo el
/// grupo valida la sede seleccionada opcional (<c>X-Branch-Id</c>) antes del endpoint; <c>/health</c> queda fuera.
/// </summary>
public static class OrganizationEndpoints
{
    public static IEndpointRouteBuilder MapOrganizationEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var api = app.MapGroup("/api/v1");
        api.AddEndpointFilter<BranchSelectionFilter>();
        api.MapTenantEndpoints();
        api.MapBranchEndpoints();
        return app;
    }
}

using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Organization;

/// <summary>
/// Los catorce endpoints del maestro de organización y sede bajo <c>/api/v1</c> (contrato E-01 a E-14). Los datos se
/// acotan solo por el tenant del portador; no hay filtro por sede (decisión del propietario 2026-12-18, deja sin
/// efecto D-058).
/// </summary>
public static class OrganizationEndpoints
{
    public static IEndpointRouteBuilder MapOrganizationEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var api = app.MapGroup("/api/v1");
        api.MapTenantEndpoints();
        api.MapBranchEndpoints();
        return app;
    }
}

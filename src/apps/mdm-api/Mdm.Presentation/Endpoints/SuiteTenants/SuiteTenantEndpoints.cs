using MediatR;
using Mdm.Application.Parties.Queries;
using Mdm.Application.SuiteTenants;
using Mdm.Presentation.Endpoints.Organization;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.SuiteTenants;

/// <summary>
/// Los tenants de la suite (P-35 y P-36, D-082), en solo lectura: los administra SSM. El tenant interno los ve todos; un cliente, solo
/// el suyo, y el de otro responde 404 como si no existiera. No es <c>/api/v1/tenants</c>, el modelo anterior de organizaciones (G-552).
/// </summary>
public static class SuiteTenantEndpoints
{
    internal const string Root = "/api/v1/suite-tenants";

    public static IEndpointRouteBuilder MapSuiteTenantEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var tenants = app.MapGroup(Root).WithTags("SuiteTenants").RequireAuthorization(MdmPolicies.TenantsRead);
        tenants.MapGet("/", ListAsync);
        tenants.MapGet("/{tenantId:guid}", GetAsync);
        return app;
    }

    // P-35
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var query = c.Http.Request.Query;
        if (QueryValues.Text(query["limit"]) is { } raw && QueryValues.Number(raw) is null)
        {
            return Problems.FromError(c.Http, PartyListErrors.LimitInvalid);
        }

        var page = await c.Sender.Send(
            new ListSuiteTenantsQuery(QueryValues.Text(query["search"]), QueryValues.Text(query["status"]), QueryValues.Number(query["limit"]), QueryValues.Text(query["cursor"])),
            c.Ct).ConfigureAwait(false);
        return page.IsFailure
            ? page.ToProblem(c.Http)
            : TypedResults.Ok(new CursorResponse<SuiteTenantDto>(page.Value.Items, page.Value.NextCursor, page.Value.HasMore));
    }

    // P-36. Sin ETag: no se escribe desde aquí.
    private static async Task<IResult> GetAsync(Guid tenantId, HttpContext http, ISender sender)
    {
        var tenant = await sender.Send(new GetSuiteTenantQuery(tenantId), http.RequestAborted).ConfigureAwait(false);
        return tenant.IsFailure ? tenant.ToProblem(http) : TypedResults.Ok(tenant.Value);
    }
}

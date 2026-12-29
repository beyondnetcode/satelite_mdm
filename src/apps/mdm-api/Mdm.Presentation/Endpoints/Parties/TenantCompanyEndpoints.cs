using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Parties.Commands;
using Mdm.Application.Parties.Queries;
using Mdm.Presentation.Endpoints.Organization;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>P-33.</summary>
public sealed record LinkTenantCompanyRequest(Guid? PartyId);

/// <summary>P-33: el vínculo creado.</summary>
public sealed record TenantCompanyCreatedResponse(Guid PartyId, long Version);

/// <summary>
/// La empresa del tenant de la petición (P-32 a P-34, D-080). La ruta no lleva identificador: el tenant sale del portador, así que
/// nadie puede leer ni cambiar la de otro. Vincular no cambia el socio; por eso pide el permiso de modificar y no el de ciclo de vida.
/// </summary>
internal static class TenantCompanyEndpoints
{
    internal const string Root = "/api/v1/tenant-company";

    public static void MapTenantCompanyEndpoints(this IEndpointRouteBuilder app)
    {
        var company = app.MapGroup(Root).WithTags("Parties");
        company.MapGet("/", GetAsync).RequireAuthorization(MdmPolicies.Read);
        company.MapPut("/", LinkAsync).RequireAuthorization(MdmPolicies.Update);
        company.MapDelete("/", UnlinkAsync).RequireAuthorization(MdmPolicies.Update);
    }

    // P-32. Nunca 304: el nombre y el rol son del socio y cambian sin que cambie la versión del vínculo.
    private static async Task<IResult> GetAsync([AsParameters] RootCall c)
    {
        var company = await c.Sender.Send(new GetTenantCompanyQuery(), c.Ct).ConfigureAwait(false);
        if (company.IsFailure)
        {
            return company.ToProblem(c.Http);
        }

        return company.Value.Version is { } version
            ? ETags.OkWithVersion(c.Http, version, company.Value)
            : TypedResults.Ok(company.Value);
    }

    // P-33
    private static async Task<IResult> LinkAsync([AsParameters] RootCall c, [FromBody] LinkTenantCompanyRequest? body)
    {
        var precondition = ETags.ReadDeclareOrMatch(c.Http);
        if (precondition?.Failure is { } failure)
        {
            return failure;
        }

        var linked = await c.Sender.Send(new LinkTenantCompanyCommand(body?.PartyId ?? Guid.Empty, precondition?.Version), c.Ct).ConfigureAwait(false);
        return linked is { IsSuccess: true, Value.Created: false }
            ? Mdm.Domain.Kernel.Result<long>.Success(linked.Value.Version).ToNoContent(c.Http)
            : linked.ToCreated(c.Http, l => new CreatedResource(Root, l.Version, new TenantCompanyCreatedResponse(l.PartyId, l.Version)));
    }

    // P-34: 204 sin ETag, porque ya no hay vínculo.
    private static async Task<IResult> UnlinkAsync([AsParameters] RootCall c, [FromBody] ActionRequest? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var unlinked = await c.Sender.Send(new UnlinkTenantCompanyCommand(precondition.Version, body?.Reason), c.Ct).ConfigureAwait(false);
        return unlinked.IsFailure ? unlinked.ToProblem(c.Http) : TypedResults.NoContent();
    }
}

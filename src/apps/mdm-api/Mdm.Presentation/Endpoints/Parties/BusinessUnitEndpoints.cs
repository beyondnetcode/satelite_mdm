using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.BusinessUnits;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Endpoints.Reference;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Parámetros comunes de un endpoint de una fila de un catálogo, que se nombra por su código exacto.</summary>
public readonly record struct CatalogItemCall(string Code, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>C-28 y C-29. Al cambiar, el código no se admite.</summary>
public sealed record BusinessUnitRequest(string? Code, string? Name, string? Description)
{
    internal BusinessUnitInput ToInput() => new(Name, Description);
}

/// <summary>Resultado del alta de una fila de catálogo: su código ya normalizado y su versión.</summary>
public sealed record CatalogItemCreatedResponse(string Code, long Version);

/// <summary>
/// Catálogo de unidades de negocio (C-27 a C-31 y C-36 de API-MDM-002, D-114). Es un dato de la plataforma: lo lee cualquier tenant y solo lo
/// cambia el interno. La lista la lee también quien ve servicios (D-133). Toda escritura menos el alta exige <c>If-Match</c>.
/// </summary>
internal static class BusinessUnitEndpoints
{
    private const string Root = "/api/v1/catalogs/business-units";

    public static void MapBusinessUnitEndpoints(this IEndpointRouteBuilder app)
    {
        var units = app.MapGroup(Root).WithTags("PartyCatalogs");
        units.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.ServiceLinkRead);
        units.MapGet("/{code}", GetAsync).RequireAuthorization(MdmPolicies.Read);
        units.MapPost("/", RegisterAsync).RequireAuthorization(MdmPolicies.PartyCatalogAdmin);
        units.MapPut("/{code}", ChangeAsync).RequireAuthorization(MdmPolicies.PartyCatalogAdmin);
        units.MapSwitch("/{code}/deactivate", active: false);
        units.MapSwitch("/{code}/activate", active: true);
    }

    // C-27: el ETag cambia con cualquier unidad, también con una que el filtro deja fuera.
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var includeInactive = ReferenceEndpoints.ReadIncludeInactive(c.Http.Request.Query);
        if (includeInactive.IsFailure)
        {
            return includeInactive.ToProblem(c.Http);
        }

        var list = await c.Sender.Send(new ListBusinessUnitsQuery(includeInactive.Value), c.Ct).ConfigureAwait(false);
        return list.IsFailure
            ? list.ToProblem(c.Http)
            : ETags.OkOrNotModified(c.Http, list.Value.CatalogVersion, new ItemsResponse<BusinessUnitDto>(list.Value.Items));
    }

    // C-36
    private static async Task<IResult> GetAsync([AsParameters] CatalogItemCall c)
    {
        var unit = await c.Sender.Send(new GetBusinessUnitQuery(c.Code), c.Ct).ConfigureAwait(false);
        return unit.IsFailure ? unit.ToProblem(c.Http) : ETags.OkOrNotModified(c.Http, unit.Value.Version, unit.Value);
    }

    // C-28
    private static async Task<IResult> RegisterAsync([AsParameters] RootCall c, [FromBody] BusinessUnitRequest? body)
    {
        var request = body ?? new BusinessUnitRequest(null, null, null);
        var created = await c.Sender.Send(new RegisterBusinessUnitCommand(request.Code, request.ToInput()), c.Ct).ConfigureAwait(false);
        return created.ToCreated(c.Http, w => new CreatedResource($"{Root}/{w.Code}", w.Version, new CatalogItemCreatedResponse(w.Code, w.Version)));
    }

    // C-29
    private static Task<IResult> ChangeAsync([AsParameters] CatalogItemCall c, [FromBody] BusinessUnitRequest? body) =>
        WriteAsync(
            c,
            body?.Code is null ? null : "code",
            version => new ChangeBusinessUnitCommand(c.Code, version, (body ?? new BusinessUnitRequest(null, null, null)).ToInput()));

    // C-30 y C-31
    private static void MapSwitch(this RouteGroupBuilder units, string route, bool active) =>
        units.MapPost(route, ([AsParameters] CatalogItemCall c) => WriteAsync(c, null, version => new SetBusinessUnitActiveCommand(c.Code, version, active)))
            .RequireAuthorization(MdmPolicies.PartyCatalogAdmin);

    /// <summary>La precondición (428), lo que no se admite (400) y la escritura: 204 con el nuevo <c>ETag</c>.</summary>
    private static async Task<IResult> WriteAsync(CatalogItemCall c, string? notAllowed, Func<long, IRequest<Result<BusinessUnitWritten>>> command)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        if (notAllowed is not null)
        {
            return LinkQueryRules.FieldProblem(c.Http, BusinessUnitErrors.Validation.FieldNotAllowed, notAllowed);
        }

        var written = await c.Sender.Send(command(precondition.Version), c.Ct).ConfigureAwait(false);
        return written.IsFailure ? written.ToProblem(c.Http) : Result<long>.Success(written.Value.Version).ToNoContent(c.Http);
    }
}

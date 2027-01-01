using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Reference;
using Mdm.Application.Reference.Commands;
using Mdm.Application.Reference.Queries;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Reference;

/// <summary>Parámetros comunes de un endpoint de una categoría, que se nombra por su código exacto.</summary>
public readonly record struct ServiceCategoryCall(string Code, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>SC-07 y SC-08. Al cambiar, el código sobra; si llega, tiene que ser el de la ruta.</summary>
public sealed record ServiceCategoryRequest(string? Code, string? Name)
{
    public bool? Active { get; init; }
}

/// <summary>Resultado del alta: la categoría se identifica por su código ya normalizado.</summary>
public sealed record ServiceCategoryCreatedResponse(string Code, long Version);

/// <summary>
/// Lista, ficha y mantenimiento de las categorías de servicio (SC-01 y SC-06 a SC-10 de API-MDM-004, D-110). Son un dato de la plataforma: las lee cualquiera
/// y solo las cambia el tenant interno. Toda escritura menos el alta exige <c>If-Match</c>.
/// </summary>
internal static class ServiceCategoryEndpoints
{
    private const string Root = "/api/v1/catalogs/service-categories";

    // Un código sin la forma de los guardados no es una ruta de categoría: 404.
    private const string One = "/{code:regex(^[A-Z][A-Z0-9_]{{1,49}}$)}";

    public static void MapServiceCategory(this IEndpointRouteBuilder app)
    {
        var categories = app.MapGroup(Root).WithTags("ServiceCatalogs");
        categories.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.ServicesRead);
        categories.MapGet(One, GetAsync).RequireAuthorization(MdmPolicies.ServicesRead);
        categories.MapPost("/", RegisterAsync).RequireAuthorization(MdmPolicies.ServiceCatalogAdmin);
        categories.MapPut(One, ([AsParameters] ServiceCategoryCall c, [FromBody] ServiceCategoryRequest? body) =>
            ChangeAsync(c, version => new ChangeServiceCategoryCommand(c.Code, version, body?.Name) { BodyCode = body?.Code, Active = body?.Active }))
            .RequireAuthorization(MdmPolicies.ServiceCatalogAdmin);
        categories.MapSwitch(One + "/deactivate", active: false);
        categories.MapSwitch(One + "/activate", active: true);
    }

    // SC-01
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var includeInactive = ReferenceEndpoints.ReadIncludeInactive(c.Http.Request.Query);
        return includeInactive.IsFailure
            ? includeInactive.ToProblem(c.Http)
            : ReferenceEndpoints.ToList(
                await c.Sender.Send(new ListServiceCategoriesQuery(includeInactive.Value), c.Ct).ConfigureAwait(false), c.Http, ServiceCategoryResponse.From);
    }

    // SC-06
    private static async Task<IResult> GetAsync([AsParameters] ServiceCategoryCall c)
    {
        var category = await c.Sender.Send(new GetServiceCategoryQuery(c.Code), c.Ct).ConfigureAwait(false);
        return category.IsFailure ? category.ToProblem(c.Http) : ETags.OkOrNotModified(c.Http, category.Value.Version, ServiceCategoryResponse.From(category.Value));
    }

    // SC-07
    private static async Task<IResult> RegisterAsync([AsParameters] RootCall c, [FromBody] ServiceCategoryRequest? body)
    {
        var command = new RegisterServiceCategoryCommand(body?.Code, body?.Name) { Active = body?.Active };
        var created = await c.Sender.Send(command, c.Ct).ConfigureAwait(false);
        return created.ToCreated(c.Http, w => new CreatedResource($"{Root}/{w.Code}", w.Version, new ServiceCategoryCreatedResponse(w.Code, w.Version)));
    }

    // SC-09 y SC-10
    private static void MapSwitch(this RouteGroupBuilder categories, string route, bool active) =>
        categories.MapPost(route, ([AsParameters] ServiceCategoryCall c) => ChangeAsync(c, version => new SetServiceCategoryActiveCommand(c.Code, version, active)))
            .RequireAuthorization(MdmPolicies.ServiceCatalogAdmin);

    /// <summary>Lee la precondición y manda la escritura: 204 con el nuevo <c>ETag</c>.</summary>
    private static async Task<IResult> ChangeAsync(ServiceCategoryCall c, Func<long, IRequest<Result<ServiceCategoryWritten>>> command)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var written = await c.Sender.Send(command(precondition.Version), c.Ct).ConfigureAwait(false);
        return written.IsFailure ? written.ToProblem(c.Http) : Result<long>.Success(written.Value.Version).ToNoContent(c.Http);
    }
}

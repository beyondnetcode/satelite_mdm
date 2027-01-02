using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Common;
using Mdm.Application.ExternalSystems;
using Mdm.Application.ExternalSystems.Commands;
using Mdm.Application.ExternalSystems.DTOs;
using Mdm.Application.ExternalSystems.Queries;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.ExternalSystems;

/// <summary>Parámetros comunes de un endpoint de un sistema externo, que se nombra por su código exacto.</summary>
public readonly record struct ExternalSystemCall(string Code, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>C-10 y C-11; el código solo cuenta al registrar.</summary>
public sealed record ExternalSystemRequest(string? Code, string? Name)
{
    public string? Description { get; init; }

    public IReadOnlyList<ExternalSystemEntryInput?>? Instances { get; init; }

    public IReadOnlyList<ExternalSystemEntryInput?>? ObjectTypes { get; init; }

    public string? Origin { get; init; }

    public bool? AcceptsReferences { get; init; }

    internal static ExternalSystemInput InputOf(ExternalSystemRequest? body) => new(body?.Name)
    {
        Description = body?.Description,
        Instances = body?.Instances,
        ObjectTypes = body?.ObjectTypes,
        Origin = body?.Origin,
        AcceptsReferences = body?.AcceptsReferences,
    };
}

/// <summary>Cuerpo del alta: además del identificador, el código ya normalizado, que es el de la ruta.</summary>
public sealed record ExternalSystemCreatedResponse(Guid Id, string Code, long Version);

/// <summary>
/// Catálogo de sistemas externos del tenant (C-09 a C-13 y C-35 de API-MDM-002, D-106). Lo lee quien lee socios, y la lista también quien lee servicios (D-133); lo mantiene quien
/// administra catálogos. Toda escritura menos el alta exige <c>If-Match</c>.
/// </summary>
public static class ExternalSystemEndpoints
{
    private const string Root = "/api/v1/catalogs/external-systems";
    private const string One = "/{code}";

    public static IEndpointRouteBuilder MapExternalSystemEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var systems = app.MapGroup(Root).WithTags("ExternalSystems");
        systems.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.ServiceLinkRead);
        systems.MapPost("/", RegisterAsync).RequireAuthorization(MdmPolicies.CatalogAdmin);
        systems.MapGet(One, GetAsync).RequireAuthorization(MdmPolicies.Read);
        systems.MapPut(One, ([AsParameters] ExternalSystemCall c, [FromBody] ExternalSystemRequest? body) =>
            ChangeAsync(c, version => new ChangeExternalSystemCommand(c.Code, version, ExternalSystemRequest.InputOf(body)))).RequireAuthorization(MdmPolicies.CatalogAdmin);
        systems.MapSwitch(One + "/deactivate", active: false);
        systems.MapSwitch(One + "/activate", active: true);
        return app;
    }

    // C-09
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var raw = QueryValues.Text(c.Http.Request.Query["includeInactive"]);
        if (raw is not null && QueryValues.Flag(raw) is null)
        {
            return Problems.FromError(c.Http, ApplicationErrors.Validation.IncludeInactiveInvalid);
        }

        var systems = await c.Sender.Send(new ListExternalSystemsQuery(QueryValues.Flag(raw) ?? false), c.Ct).ConfigureAwait(false);
        return systems.IsFailure ? systems.ToProblem(c.Http) : ETags.OkOrNotModifiedByContent(c.Http, new ItemsResponse<ExternalSystemDto>(systems.Value));
    }

    // C-10
    private static async Task<IResult> RegisterAsync([AsParameters] RootCall c, [FromBody] ExternalSystemRequest? body)
    {
        var created = await c.Sender.Send(new RegisterExternalSystemCommand(body?.Code, ExternalSystemRequest.InputOf(body)), c.Ct).ConfigureAwait(false);
        return created.ToCreated(c.Http, w => new CreatedResource($"{Root}/{w.Code}", w.Version, new ExternalSystemCreatedResponse(w.Id, w.Code, w.Version)));
    }

    // C-35
    private static async Task<IResult> GetAsync([AsParameters] ExternalSystemCall c)
    {
        var system = await c.Sender.Send(new GetExternalSystemQuery(c.Code), c.Ct).ConfigureAwait(false);
        return system.IsFailure ? system.ToProblem(c.Http) : ETags.OkOrNotModified(c.Http, system.Value.Version, system.Value);
    }

    // C-12 y C-13
    private static void MapSwitch(this RouteGroupBuilder systems, string route, bool active) =>
        systems.MapPost(route, ([AsParameters] ExternalSystemCall c, [FromBody] ActionRequest? body) =>
                ChangeAsync(c, version => new SetExternalSystemActiveCommand(c.Code, version, active) { Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.CatalogAdmin);

    /// <summary>Lee la precondición y manda la escritura: 204 con el nuevo <c>ETag</c>.</summary>
    private static async Task<IResult> ChangeAsync(ExternalSystemCall c, Func<long, IRequest<Result<ExternalSystemWritten>>> command)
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

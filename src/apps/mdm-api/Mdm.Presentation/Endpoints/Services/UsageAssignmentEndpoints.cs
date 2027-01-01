using System.Text.Json;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Services.Commands;
using Mdm.Application.Services.DTOs;
using Mdm.Application.Services.Queries;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.Services;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Services;

/// <summary>Parámetros de un endpoint sobre una asociación de un uso.</summary>
public readonly record struct UsageAssignmentCall(Guid ServiceId, string UsageKind, Guid AssignmentId, HttpContext Http, ISender Sender)
{
    internal AssignmentRef Target => new(Application.Services.ServiceCodes.UsageOf(UsageKind)!, AssignmentId);

    internal ServiceCall Service => new(ServiceId, Http, Sender);
}

/// <summary>Cuerpo de S-26.</summary>
public sealed record AddUsageAssignmentRequest(Guid? PartyId, string? BusinessUnitCode, DateOnly? ValidFrom, DateOnly? ValidTo)
{
    /// <summary>La sede no se guarda (G-809): se rechaza en vez de perderse.</summary>
    public JsonElement? EstablishmentIds { get; init; }

    internal UsageAssignmentInput ToInput() => new(PartyId, BusinessUnitCode, ValidFrom, ValidTo);
}

/// <summary>
/// Con qué empresas del grupo y unidades de negocio se usa cada uso (S-25 a S-27, D-120) y su consulta transversal (S-28). Las escribe quien aprueba,
/// en todo estado del servicio y con su versión.
/// </summary>
internal static class UsageAssignmentEndpoints
{
    private const string Assignments = ServiceUsageEndpoints.Usage + "/assignments";

    public static void MapUsageAssignments(this RouteGroupBuilder services)
    {
        services.MapGet(Assignments, ListAsync).RequireAuthorization(MdmPolicies.ServicesRead);
        services.MapPost(Assignments, AddAsync).RequireAuthorization(MdmPolicies.ServicesApprove);
        services.MapPost(Assignments + "/{assignmentId:guid}/end", ([AsParameters] UsageAssignmentCall c, [FromBody] EndValidityRequest? body) =>
                ServiceEndpoints.ChangeAsync(c.Service, version => new EndUsageAssignmentCommand(c.ServiceId, version, c.Target) { ValidTo = body?.ValidTo, Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.ServicesApprove);
    }

    public static void MapUsageAssignmentSearch(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/v1/service-usage-assignments", SearchAsync).WithTags("Services").RequireAuthorization(MdmPolicies.ServicesRead);

    // S-25: sin ETag propio; la versión que protege la escritura es la del servicio.
    private static async Task<IResult> ListAsync([AsParameters] ServiceUsageCall c)
    {
        if (LinkQueryRules.FirstUnreadable(c.Http) is { } unreadable)
        {
            return unreadable;
        }

        var query = c.Http.Request.Query;
        var found = await c.Sender.Send(
            new ListUsageAssignmentsQuery(c.ServiceId, c.Kind, QueryValues.Text(query["status"]), QueryValues.Date(query["asOf"])), c.Service.Ct).ConfigureAwait(false);
        return found.IsFailure ? found.ToProblem(c.Http) : TypedResults.Ok(new ItemsResponse<UsageAssignmentDto>(found.Value));
    }

    // S-26: no hay una ruta que lea una sola; la lista del uso la trae.
    private static async Task<IResult> AddAsync([AsParameters] ServiceUsageCall c, [FromBody] AddUsageAssignmentRequest? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        if (body?.EstablishmentIds is not null)
        {
            return LinkQueryRules.FieldProblem(c.Http, BusinessUnitErrors.Validation.FieldNotAllowed, "establishmentIds");
        }

        var command = new AddUsageAssignmentCommand(c.ServiceId, precondition.Version, c.Kind, body?.ToInput() ?? new UsageAssignmentInput(null, null, null, null));
        var written = await c.Sender.Send(command, c.Service.Ct).ConfigureAwait(false);
        return written.ToCreated(c.Http, w => new CreatedResource(
            $"{ServiceEndpoints.Root}/{c.ServiceId}/usages/{c.UsageKind}/assignments/{w.Id}", w.Version, new CreatedResponse(w.Id, w.Version)));
    }

    // S-28
    private static async Task<IResult> SearchAsync([AsParameters] RootCall c)
    {
        if (LinkQueryRules.FirstUnreadable(c.Http) is { } unreadable)
        {
            return unreadable;
        }

        var query = c.Http.Request.Query;
        var page = await c.Sender.Send(
            new SearchUsageAssignmentsQuery
            {
                PartyId = QueryValues.Id(query["partyId"]),
                BusinessUnitCode = QueryValues.Text(query["businessUnitCode"]),
                UsageKind = QueryValues.Text(query["usageKind"]),
                Status = QueryValues.Text(query["status"]),
                AsOf = QueryValues.Date(query["asOf"]),
                Limit = QueryValues.Number(query["limit"]),
                Cursor = QueryValues.Text(query["cursor"]),
            },
            c.Ct).ConfigureAwait(false);
        return page.IsFailure
            ? page.ToProblem(c.Http)
            : TypedResults.Ok(new CursorResponse<UsageAssignmentSearchDto>(page.Value.Items, page.Value.NextCursor, page.Value.HasMore));
    }
}

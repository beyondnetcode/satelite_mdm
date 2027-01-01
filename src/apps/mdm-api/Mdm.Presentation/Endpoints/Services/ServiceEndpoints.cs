using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Services;
using Mdm.Application.Services.Commands;
using Mdm.Application.Services.DTOs;
using Mdm.Application.Services.Queries;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Services;

/// <summary>
/// Servicios de venta y de compra (S-01 a S-28 de API-MDM-004, D-111, D-118 y D-120) bajo <c>/api/v1/services</c>. Toda escritura menos el alta exige
/// <c>If-Match</c> con la versión del servicio, también la de un uso, de un tratamiento o de una asociación; una referencia externa, con la suya.
/// </summary>
public static class ServiceEndpoints
{
    internal const string Root = "/api/v1/services";

    private const string One = "/{serviceId:guid}";

    public static IEndpointRouteBuilder MapServiceEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var services = app.MapGroup(Root).WithTags("Services");
        services.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.ServicesRead);
        services.MapPost("/", DraftAsync).RequireAuthorization(MdmPolicies.ServicesMaintain).RequireRateLimiting(HttpHardening.CreatePolicy);
        services.MapGet(One, GetAsync).RequireAuthorization(MdmPolicies.ServicesRead);
        services.MapGet(One + "/history", ListHistoryAsync).RequireAuthorization(MdmPolicies.ServicesRead);
        services.MapPut(One, ([AsParameters] ServiceCall c, [FromBody] ServiceRequest? body) =>
                ChangeAsync(c, version => new ChangeServiceCommand(c.ServiceId, version, InputOf(body))))
            .RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapActivation();
        services.MapTransition((HttpMethods.Delete, One), ServiceTransition.Discard).RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapTransition((HttpMethods.Post, One + "/block"), ServiceTransition.Block).RequireAuthorization(MdmPolicies.ServicesApprove);
        services.MapTransition((HttpMethods.Post, One + "/unblock"), ServiceTransition.Unblock).RequireAuthorization(MdmPolicies.ServicesApprove);
        services.MapTransition((HttpMethods.Post, One + "/discontinue"), ServiceTransition.Discontinue).RequireAuthorization(MdmPolicies.ServicesApprove);
        services.MapServiceUsages();
        services.MapUsageAssignments();
        services.MapServiceReferences();
        app.MapUsageAssignmentSearch();
        return app;
    }

    /// <summary>Lee la precondición y manda la escritura: 204 con el nuevo <c>ETag</c>.</summary>
    internal static async Task<IResult> ChangeAsync(ServiceCall c, Func<long, IRequest<Result<ServiceWritten>>> command)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var written = await c.Sender.Send(command(precondition.Version), c.Ct).ConfigureAwait(false);
        return written.IsFailure ? written.ToProblem(c.Http) : Result<long>.Success(written.Value.Version).ToNoContent(c.Http);
    }

    // S-06 a S-09
    private static void MapActivation(this RouteGroupBuilder services)
    {
        const string Request = One + "/activation-request";
        services.MapPost(Request, ([AsParameters] ServiceCall c, [FromBody] CommentRequest? body) => ActivateAsync(c, approve: false, body?.Comment))
            .RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapTransition((HttpMethods.Delete, Request), ServiceTransition.WithdrawActivation).RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapPost(Request + "/approve", ([AsParameters] ServiceCall c, [FromBody] CommentRequest? body) => ActivateAsync(c, approve: true, body?.Comment))
            .RequireAuthorization(MdmPolicies.ServicesApprove);
        services.MapPost(Request + "/reject", ([AsParameters] ServiceCall c, [FromBody] ActionRequest? body) =>
                ChangeAsync(c, version => new RejectServiceActivationCommand(c.ServiceId, version, body?.Reason)))
            .RequireAuthorization(MdmPolicies.ServicesApprove);
    }

    private static RouteHandlerBuilder MapTransition(this RouteGroupBuilder services, (string Method, string Route) at, ServiceTransition transition) =>
        services.MapMethods(at.Route, [at.Method], ([AsParameters] ServiceCall c, [FromBody] ActionRequest? body) =>
            ChangeAsync(c, version => new ChangeServiceStatusCommand(c.ServiceId, version, transition) { Reason = body?.Reason }));

    private static Task<IResult> ActivateAsync(ServiceCall c, bool approve, string? comment) =>
        ChangeAsync(c, version => new ActivateServiceCommand(c.ServiceId, version, approve) { Comment = comment });

    // S-01
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var query = ListServicesParameters.Read(c.Http.Request.Query);
        if (query.IsFailure)
        {
            return query.ToProblem(c.Http);
        }

        var page = await c.Sender.Send(query.Value, c.Ct).ConfigureAwait(false);
        if (page.IsFailure)
        {
            return page.ToProblem(c.Http);
        }

        if (page.Value.TotalCount is not { } total)
        {
            return TypedResults.Ok(new CursorResponse<ServiceSummaryDto>(page.Value.Items, page.Value.NextCursor, page.Value.HasMore));
        }

        // ADR-0261 D6: la paginación por desplazamiento está en retirada.
        c.Http.Response.Headers["Deprecation"] = "true";
        var size = query.Value.PageSize ?? ListServicesQuery.DefaultPageSize;
        return TypedResults.Ok(new PagedResponse<ServiceSummaryDto>(
            page.Value.Items, query.Value.Page ?? 1, size, total, (int)Math.Ceiling(total / (double)size)));
    }

    // S-02
    private static async Task<IResult> DraftAsync([AsParameters] RootCall c, [FromBody] ServiceRequest? body)
    {
        var created = await c.Sender.Send(new DraftServiceCommand(body?.Code, InputOf(body)) { Usages = body?.Usages ?? [] }, c.Ct).ConfigureAwait(false);
        return created.ToCreated(c.Http, s => new CreatedResource($"{Root}/{s.Id}", s.Version, new CreatedResponse(s.Id, s.Version)));
    }

    // S-03
    private static async Task<IResult> GetAsync([AsParameters] ServiceCall c)
    {
        var service = await c.Sender.Send(new GetServiceQuery(c.ServiceId), c.Ct).ConfigureAwait(false);
        return service.IsFailure ? service.ToProblem(c.Http) : ETags.OkOrNotModified(c.Http, service.Value.Version, service.Value);
    }

    // S-21
    private static async Task<IResult> ListHistoryAsync([AsParameters] ServiceCall c)
    {
        var query = ListServicesParameters.ReadHistory(c.ServiceId, c.Http.Request.Query);
        if (query.IsFailure)
        {
            return query.ToProblem(c.Http);
        }

        var page = await c.Sender.Send(query.Value, c.Ct).ConfigureAwait(false);
        return page.IsFailure ? page.ToProblem(c.Http) : TypedResults.Ok(page.Value);
    }

    private static ServiceInput InputOf(ServiceRequest? body) => body?.ToInput() ?? new ServiceInput(null, null, null);
}

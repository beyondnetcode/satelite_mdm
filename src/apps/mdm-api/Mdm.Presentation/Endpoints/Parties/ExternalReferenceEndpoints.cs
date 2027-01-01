using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.ExternalReferences;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Endpoints.Services;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Parámetros comunes de un endpoint de una referencia externa.</summary>
public readonly record struct ReferenceCall(Guid ExternalReferenceId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>Parámetros de un endpoint de una referencia de un servicio.</summary>
public readonly record struct ServiceReferenceCall(Guid ServiceId, Guid ExternalReferenceId, HttpContext Http, ISender Sender)
{
    public ReferenceCall Reference => new(ExternalReferenceId, Http, Sender);
}

/// <summary>S-23.</summary>
public record LinkServiceReferenceRequest(string? SystemCode, string? SystemInstance, string? ExternalObjectType, string? ExternalKey)
{
    internal ExternalKey ToKey() => Mdm.Domain.ExternalReferences.ExternalKey.From(SystemCode, SystemInstance, (ExternalObjectType, ExternalKey));
}

/// <summary>X-02.</summary>
public sealed record LinkReferenceRequest(string? SystemCode, string? SystemInstance, string? ExternalObjectType, string? ExternalKey)
    : LinkServiceReferenceRequest(SystemCode, SystemInstance, ExternalObjectType, ExternalKey)
{
    public string? MdmObjectType { get; init; }

    public Guid? MdmObjectId { get; init; }
}

/// <summary>Cuerpo de S-22.</summary>
public sealed record ServiceReferencesResponse(IReadOnlyList<ServiceReferenceDto> Items);

/// <summary>
/// Los códigos con que otros sistemas conocen lo que guarda MDM (D-118): los de un socio, sus sedes y sus roles (X-01 a X-04 de API-MDM-002) y los
/// de un servicio (S-22 a S-24 de API-MDM-004), que piden los permisos de Servicios y no salen por las rutas de los socios.
/// </summary>
internal static class ExternalReferenceEndpoints
{
    private const string Root = "/api/v1/external-references";

    public static void MapExternalReferenceEndpoints(this IEndpointRouteBuilder app)
    {
        var references = app.MapGroup(Root).WithTags("ExternalReferences");
        references.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.Read);
        references.MapPost("/", LinkAsync).RequireAuthorization(MdmPolicies.Update);
        references.MapGet("/{externalReferenceId:guid}", GetAsync).RequireAuthorization(MdmPolicies.Read);
        references.MapDelete("/{externalReferenceId:guid}", ([AsParameters] ReferenceCall c, [FromBody] ActionRequest? body) => UnlinkAsync(c, null, body?.Reason))
            .RequireAuthorization(MdmPolicies.Update);
    }

    public static void MapServiceReferences(this RouteGroupBuilder services)
    {
        const string All = "/{serviceId:guid}/external-references";
        services.MapGet(All, ListOfServiceAsync).RequireAuthorization(MdmPolicies.ServicesRead);
        services.MapPost(All, LinkServiceAsync).RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapDelete(All + "/{externalReferenceId:guid}", ([AsParameters] ServiceReferenceCall c, [FromBody] ActionRequest? body) =>
                UnlinkAsync(c.Reference, c.ServiceId, body?.Reason))
            .RequireAuthorization(MdmPolicies.ServicesMaintain);
    }

    /// <summary>Lo que se puede vincular por las rutas de los socios; nulo si no es una de esas clases. Un servicio se vincula por la suya.</summary>
    internal static ExternalObjectKinds? PartyObjectOf(string? name)
    {
        var kind = string.IsNullOrWhiteSpace(name) ? ExternalObjectKinds.None : ExternalObjectKindNames.Parse([name]);
        return kind is ExternalObjectKinds.None or ExternalObjectKinds.Service ? null : kind;
    }

    // X-01
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        if (LinkQueryRules.FirstUnreadable(c.Http) is { } unreadable)
        {
            return unreadable;
        }

        var query = Read(c.Http.Request.Query);
        var page = await c.Sender.Send(query, c.Ct).ConfigureAwait(false);
        if (page.IsFailure)
        {
            return page.ToProblem(c.Http);
        }

        if (page.Value.TotalCount is not { } total)
        {
            return TypedResults.Ok(new CursorResponse<ExternalReferenceDto>(page.Value.Items, page.Value.NextCursor, page.Value.HasMore));
        }

        // ADR-0261 D6: la paginación por desplazamiento está en retirada.
        c.Http.Response.Headers["Deprecation"] = "true";
        var size = query.PageSize ?? ListExternalReferencesQuery.DefaultPageSize;
        return TypedResults.Ok(new PagedResponse<ExternalReferenceDto>(page.Value.Items, query.Page ?? 1, size, total, (int)Math.Ceiling(total / (double)size)));
    }

    private static ListExternalReferencesQuery Read(IQueryCollection query) => new()
    {
        MdmObjectType = QueryValues.Text(query["mdmObjectType"])?.Trim(),
        MdmObjectId = QueryValues.Id(query["mdmObjectId"]),
        PartyId = QueryValues.Id(query["partyId"]),
        SystemCode = QueryValues.Text(query["systemCode"]),
        SystemInstance = QueryValues.Text(query["systemInstance"]),
        ExternalObjectType = QueryValues.Text(query["externalObjectType"]),
        ExternalKey = QueryValues.Text(query["externalKey"]),
        SyncStatus = QueryValues.Text(query["syncStatus"]),
        Reconciled = QueryValues.Flag(query["reconciled"]),
        Limit = QueryValues.Number(query["limit"]),
        Cursor = QueryValues.Text(query["cursor"]),
        Page = QueryValues.Number(query["page"]),
        PageSize = QueryValues.Number(query["pageSize"]),
    };

    // X-02
    private static async Task<IResult> LinkAsync([AsParameters] RootCall c, [FromBody] LinkReferenceRequest? body)
    {
        var request = body ?? new LinkReferenceRequest(null, null, null, null);
        var target = new ReferenceTarget(PartyObjectOf(request.MdmObjectType) ?? ExternalObjectKinds.None, request.MdmObjectId ?? Guid.Empty);
        var linked = await c.Sender.Send(new LinkExternalReferenceCommand(request.ToKey(), target), c.Ct).ConfigureAwait(false);
        return linked.ToCreated(c.Http, w => new CreatedResource($"{Root}/{w.Id}", w.Version, new CreatedResponse(w.Id, w.Version)));
    }

    // X-03: si casa con el catálogo cambia sin su versión, así que nunca es un 304.
    private static async Task<IResult> GetAsync([AsParameters] ReferenceCall c)
    {
        var found = await c.Sender.Send(new GetExternalReferenceQuery(c.ExternalReferenceId), c.Ct).ConfigureAwait(false);
        return found.IsFailure ? found.ToProblem(c.Http) : ETags.OkWithVersion(c.Http, found.Value.Version, found.Value);
    }

    // X-04 y S-24
    private static async Task<IResult> UnlinkAsync(ReferenceCall c, Guid? serviceId, string? reason)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var unlinked = await c.Sender.Send(
            new UnlinkExternalReferenceCommand(c.ExternalReferenceId, precondition.Version, reason) { ServiceId = serviceId }, c.Ct).ConfigureAwait(false);
        return unlinked.IsFailure ? unlinked.ToProblem(c.Http) : Result<long>.Success(unlinked.Value.Version).ToNoContent(c.Http);
    }

    // S-22
    private static async Task<IResult> ListOfServiceAsync([AsParameters] ServiceCall c)
    {
        var found = await c.Sender.Send(new ListServiceReferencesQuery(c.ServiceId), c.Ct).ConfigureAwait(false);
        return found.IsFailure ? found.ToProblem(c.Http) : TypedResults.Ok(new ServiceReferencesResponse(found.Value));
    }

    // S-23: no hay una ruta que lea una sola; la lista del servicio la trae.
    private static async Task<IResult> LinkServiceAsync([AsParameters] ServiceCall c, [FromBody] LinkServiceReferenceRequest? body)
    {
        var key = (body ?? new LinkServiceReferenceRequest(null, null, null, null)).ToKey();
        var linked = await c.Sender.Send(
            new LinkExternalReferenceCommand(key, new ReferenceTarget(ExternalObjectKinds.Service, c.ServiceId)), c.Ct).ConfigureAwait(false);
        return linked.ToCreated(c.Http, w => new CreatedResource(
            $"{ServiceEndpoints.Root}/{c.ServiceId}/external-references/{w.Id}", w.Version, new CreatedResponse(w.Id, w.Version)));
    }
}

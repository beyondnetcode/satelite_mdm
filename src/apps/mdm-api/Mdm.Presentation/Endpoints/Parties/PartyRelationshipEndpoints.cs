using MediatR;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Primitives;
using Mdm.Application.PartyRelationships;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Parámetros comunes de un endpoint de una relación.</summary>
public readonly record struct RelationshipCall(Guid RelationshipId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>R-02.</summary>
public sealed record StartRelationshipRequest(Guid? FromPartyId, Guid? ToPartyId, string? KindCode)
{
    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    internal string? FirstMissing()
    {
        if (FromPartyId is null)
        {
            return "fromPartyId";
        }

        return ToPartyId is null ? "toPartyId" : null;
    }
}

/// <summary>C-24.</summary>
public sealed record RoleRulesRequest(IReadOnlyList<string?>? FromRoleTypeCodes, IReadOnlyList<string?>? ToRoleTypeCodes);

/// <summary>Relaciones entre socios (R-01 a R-04 de API-MDM-002, D-114). Cada una tiene su versión: no cambia la de sus dos socios.</summary>
internal static class PartyRelationshipEndpoints
{
    private const string Root = "/api/v1/party-relationships";

    public static void MapPartyRelationshipEndpoints(this IEndpointRouteBuilder app)
    {
        var relationships = app.MapGroup(Root).WithTags("PartyRelationships");
        relationships.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.Read);
        relationships.MapPost("/", StartAsync).RequireAuthorization(MdmPolicies.Update);
        relationships.MapGet("/{relationshipId:guid}", GetAsync).RequireAuthorization(MdmPolicies.Read);
        relationships.MapPost("/{relationshipId:guid}/end", EndAsync).RequireAuthorization(MdmPolicies.Update);
    }

    // R-01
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
            return TypedResults.Ok(new CursorResponse<PartyRelationshipDto>(page.Value.Items, page.Value.NextCursor, page.Value.HasMore));
        }

        // ADR-0261 D6: la paginación por desplazamiento está en retirada.
        c.Http.Response.Headers["Deprecation"] = "true";
        var size = query.PageSize ?? ListPartyRelationshipsQuery.DefaultPageSize;
        return TypedResults.Ok(new PagedResponse<PartyRelationshipDto>(page.Value.Items, query.Page ?? 1, size, total, (int)Math.Ceiling(total / (double)size)));
    }

    private static ListPartyRelationshipsQuery Read(IQueryCollection query) => new()
    {
        PartyId = QueryValues.Id(query["partyId"]),
        FromPartyId = QueryValues.Id(query["fromPartyId"]),
        ToPartyId = QueryValues.Id(query["toPartyId"]),
        KindCode = QueryValues.Text(query["kindCode"]),
        CurrentOnly = QueryValues.Flag(query["currentOnly"]) ?? false,
        Limit = QueryValues.Number(query["limit"]),
        Cursor = QueryValues.Text(query["cursor"]),
        Page = QueryValues.Number(query["page"]),
        PageSize = QueryValues.Number(query["pageSize"]),
    };

    // R-02
    private static async Task<IResult> StartAsync([AsParameters] RootCall c, [FromBody] StartRelationshipRequest? body)
    {
        var request = body ?? new StartRelationshipRequest(null, null, null);
        if (request.FirstMissing() is { } missing)
        {
            return LinkQueryRules.FieldProblem(c.Http, DomainErrors.Validation.IdRequired, missing);
        }

        var started = await c.Sender.Send(
            new StartPartyRelationshipCommand(request.FromPartyId, request.ToPartyId, request.KindCode) { ValidFrom = request.ValidFrom, ValidTo = request.ValidTo },
            c.Ct).ConfigureAwait(false);
        return started.ToCreated(c.Http, w => new CreatedResource($"{Root}/{w.Id}", w.Version, new CreatedResponse(w.Id, w.Version)));
    }

    // R-03: el nombre de sus socios y si está vigente hoy cambian sin su versión, así que nunca es un 304.
    private static async Task<IResult> GetAsync([AsParameters] RelationshipCall c)
    {
        var found = await c.Sender.Send(new GetPartyRelationshipQuery(c.RelationshipId), c.Ct).ConfigureAwait(false);
        return found.IsFailure ? found.ToProblem(c.Http) : ETags.OkWithVersion(c.Http, found.Value.Version, found.Value);
    }

    // R-04
    private static async Task<IResult> EndAsync([AsParameters] RelationshipCall c, [FromBody] EndValidityRequest? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var ended = await c.Sender.Send(
            new EndPartyRelationshipCommand(c.RelationshipId, precondition.Version, body?.ValidTo, body?.Reason), c.Ct).ConfigureAwait(false);
        return ended.IsFailure ? ended.ToProblem(c.Http) : Result<long>.Success(ended.Value.Version).ToNoContent(c.Http);
    }
}

/// <summary>
/// Roles que pide cada extremo de un tipo de relación (C-24) y lo que rompería cambiarlos (C-25). Son de la plataforma (D-114). La lista
/// (C-04) está con los demás catálogos.
/// </summary>
internal static class RelationshipKindEndpoints
{
    public static void MapRelationshipKindEndpoints(this IEndpointRouteBuilder app)
    {
        var rules = app.MapGroup("/api/v1/catalogs/relationship-kinds/{code}/role-rules").WithTags("PartyCatalogs").RequireAuthorization(MdmPolicies.PartyCatalogAdmin);
        rules.MapPut("/", ChangeAsync);
        rules.MapGet("/impact", GetImpactAsync);
    }

    // C-24
    private static async Task<IResult> ChangeAsync([AsParameters] CatalogItemCall c, [FromBody] RoleRulesRequest? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var written = await c.Sender.Send(
            new ChangeRoleRulesCommand(c.Code, precondition.Version) { From = body?.FromRoleTypeCodes, To = body?.ToRoleTypeCodes }, c.Ct).ConfigureAwait(false);
        return written.IsFailure ? written.ToProblem(c.Http) : Result<long>.Success(written.Value.Version).ToNoContent(c.Http);
    }

    // C-25
    private static async Task<IResult> GetImpactAsync([AsParameters] CatalogItemCall c)
    {
        if (LinkQueryRules.FirstUnreadable(c.Http) is { } unreadable)
        {
            return unreadable;
        }

        var query = c.Http.Request.Query;
        var impact = await c.Sender.Send(
            new GetRoleRulesImpactQuery(c.Code)
            {
                From = Codes(query, "fromRoleTypeCodes"),
                To = Codes(query, "toRoleTypeCodes"),
                Limit = QueryValues.Number(query["limit"]),
                Cursor = QueryValues.Text(query["cursor"]),
            },
            c.Ct).ConfigureAwait(false);
        return impact.IsFailure ? impact.ToProblem(c.Http) : TypedResults.Ok(impact.Value);
    }

    /// <summary>Nulo si no llega, que es la regla actual; presente y vacío, sin regla.</summary>
    private static List<string>? Codes(IQueryCollection query, string name) =>
        query.TryGetValue(name, out StringValues raw) ? QueryValues.List(raw) : null;
}

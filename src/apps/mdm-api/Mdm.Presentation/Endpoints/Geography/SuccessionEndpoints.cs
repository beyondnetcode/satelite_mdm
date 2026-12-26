using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Common;
using Mdm.Application.Geography;
using Mdm.Application.Geography.Successions;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Endpoints.Organization;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Geography;

/// <summary>Cuerpo de PL-05.</summary>
public sealed record OfficialNameBody(string? LanguageCode, string? OfficialName, string? Reason);

/// <summary>Cuerpo de SU-02.</summary>
public sealed record ProposeSuccessionBody(string? Type, string? LegalAct, DateOnly? EffectiveOn, IReadOnlyList<ParticipantInput>? Participants, string? Note);

/// <summary>Cuerpo de SU-07.</summary>
public sealed record ResolveAddressBody(string? Decision, Guid? TargetPlaceId, string? Reason);

/// <summary>Las direcciones que hay que revisar: las del tenant que aprueba, y de los demás solo cuántas.</summary>
public sealed record AffectedAddressesResponse(int TotalCount, int OtherTenantsCount, IReadOnlyList<AffectedAddressDto> Items, string? Next);

/// <summary>Respuesta de SU-04.</summary>
public sealed record SuccessionApprovalResponse(Guid SuccessionId, string Status, long Version, AffectedAddressesResponse AffectedAddresses);

/// <summary>Parámetros comunes de un endpoint de sucesión.</summary>
public readonly record struct SuccessionCall(Guid SuccessionId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>Lo común de las escrituras de Geografía: precondición, orden y respuesta.</summary>
internal static class GeographyWrites
{
    public static async Task<IResult> ChangeAsync(HttpContext http, ISender sender, Func<long, IRequest<Result<GeographyWritten>>> command)
    {
        var precondition = ETags.ReadIfMatch(http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var written = await sender.Send(command(precondition.Version), http.RequestAborted).ConfigureAwait(false);
        return written.IsFailure ? written.ToProblem(http) : Result<long>.Success(written.Value.Version).ToNoContent(http);
    }

    public static IResult Created(HttpContext http, Result<GeographyWritten> written, string root) =>
        written.ToCreated(http, w => new CreatedResource($"{root}/{w.Id}", w.Version, new CreatedResponse(w.Id, w.Version)));

    /// <summary>El error de un parámetro que no se puede leer; nulo si todos se leen.</summary>
    public static string? FirstUnreadable(IQueryCollection query, params (string Name, Func<string?, bool> IsReadable, string Error)[] rules) =>
        Array.Find(rules, r => QueryValues.Text(query[r.Name]) is { } raw && !r.IsReadable(raw)).Error;
}

/// <summary>
/// Sucesiones territoriales (API-MDM-003 §3.7): SU-01 a SU-08. Leer pide el scope de Geografía; proponer, aprobar, rechazar y reintentar, el suyo
/// y ser el tenant interno (D-069). Lo que se hace con una dirección lo decide el tenant dueño, con el permiso con que la edita (D-079).
/// </summary>
public static class SuccessionEndpoints
{
    private const string Root = "/api/v1/geo/successions";
    private const string One = "/{successionId:guid}";
    private const int NextLimit = 100;

    private static readonly string[] ListFilters = ["placeId", "status", "effectiveFrom"];

    public static IEndpointRouteBuilder MapSuccessionEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var successions = app.MapGroup(Root).WithTags("Successions");
        successions.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        successions.MapPost("/", ProposeAsync).RequireAuthorization(MdmPolicies.GeographyMaintain);
        successions.MapGet(One, GetAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        successions.MapPost(One + "/approve", ApproveAsync).RequireAuthorization(MdmPolicies.GeographyApprove);
        successions.MapPost(One + "/reject", ([AsParameters] SuccessionCall c, [FromBody] ActionRequest? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new RejectSuccessionCommand(c.SuccessionId, v, body?.Reason))).RequireAuthorization(MdmPolicies.GeographyApprove);
        successions.MapPost(One + "/participants/{participantId:guid}/retry", ([AsParameters] SuccessionCall c, Guid participantId, [FromBody] ActionRequest? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new RetryParticipantCommand(c.SuccessionId, v, participantId) { Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.GeographyApprove);
        successions.MapGet(One + "/affected-addresses", ListAffectedAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        successions.MapPost(One + "/affected-addresses/{reviewId:guid}/resolve", ([AsParameters] SuccessionCall c, Guid reviewId, [FromBody] ResolveAddressBody? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new ResolveAffectedAddressCommand(c.SuccessionId, reviewId, v)
            {
                Decision = body?.Decision,
                TargetPlaceId = body?.TargetPlaceId,
                Reason = body?.Reason,
            })).RequireAuthorization(MdmPolicies.Update);
        return app;
    }

    // SU-01
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var query = c.Http.Request.Query;
        var unreadable = GeographyWrites.FirstUnreadable(
            query,
            ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid),
            ("placeId", v => QueryValues.Id(v) is not null, DomainErrors.Validation.IdRequired),
            ("effectiveFrom", v => QueryValues.Date(v) is not null, PartyErrors.Validation.DateInvalid),
            ("effectiveTo", v => QueryValues.Date(v) is not null, PartyErrors.Validation.DateInvalid));
        if (unreadable is not null)
        {
            return Problems.FromError(c.Http, unreadable);
        }

        var page = await c.Sender.Send(
            new ListSuccessionsQuery
            {
                Status = QueryValues.Text(query["status"]),
                Type = QueryValues.Text(query["type"]),
                PlaceId = QueryValues.Id(query["placeId"]),
                EffectiveFrom = QueryValues.Date(query["effectiveFrom"]),
                EffectiveTo = QueryValues.Date(query["effectiveTo"]),
                Limit = QueryValues.Number(query["limit"]),
                Cursor = QueryValues.Text(query["cursor"]),
            },
            c.Ct).ConfigureAwait(false);
        if (page.IsSuccess)
        {
            return TypedResults.Ok(new CursorResponse<SuccessionSummaryDto>(page.Value.Items, page.Value.NextCursor, page.Value.NextCursor is not null));
        }

        return page.Error switch
        {
            PartyListErrors.FilterRequired => Problems.FromError(c.Http, page.Error, [new("requiredFilters", ListFilters)]),
            SuccessionListErrors.RangeExceeded => Problems.FromError(c.Http, page.Error, [new("maxDays", SuccessionListErrors.MaxDays)]),
            _ => page.ToProblem(c.Http),
        };
    }

    // SU-02
    private static async Task<IResult> ProposeAsync([AsParameters] RootCall c, [FromBody] ProposeSuccessionBody? body)
    {
        var proposed = await c.Sender.Send(
            new ProposeSuccessionCommand(body?.Type, body?.LegalAct, body?.EffectiveOn, body?.Participants ?? []) { Note = body?.Note }, c.Ct).ConfigureAwait(false);
        return GeographyWrites.Created(c.Http, proposed, Root);
    }

    // SU-03: sin 304, porque el número de direcciones afectadas y el nombre de cada lugar cambian sin que cambie su versión.
    private static async Task<IResult> GetAsync([AsParameters] SuccessionCall c)
    {
        var succession = await c.Sender.Send(new GetSuccessionQuery(c.SuccessionId), c.Ct).ConfigureAwait(false);
        return succession.IsFailure ? succession.ToProblem(c.Http) : ETags.OkWithVersion(c.Http, succession.Value.Version, succession.Value);
    }

    // SU-04
    private static async Task<IResult> ApproveAsync([AsParameters] SuccessionCall c, [FromBody] ActionRequest? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var approved = await c.Sender.Send(new ApproveSuccessionCommand(c.SuccessionId, precondition.Version, body?.Reason), c.Ct).ConfigureAwait(false);
        if (approved.IsFailure)
        {
            return approved.ToProblem(c.Http);
        }

        var result = approved.Value;
        var next = result.Affected.NextCursor is { } cursor ? $"{Root}/{result.SuccessionId}/affected-addresses?limit={NextLimit}&cursor={cursor}" : null;
        return ETags.OkWithVersion(c.Http, result.Version, new SuccessionApprovalResponse(
            result.SuccessionId, result.Status, result.Version, new AffectedAddressesResponse(result.TotalCount, result.OtherTenantsCount, result.Affected.Items, next)));
    }

    // SU-06
    private static async Task<IResult> ListAffectedAsync([AsParameters] SuccessionCall c)
    {
        var query = c.Http.Request.Query;
        if (GeographyWrites.FirstUnreadable(query, ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid)) is { } unreadable)
        {
            return Problems.FromError(c.Http, unreadable);
        }

        var page = await c.Sender.Send(
            new ListAffectedAddressesQuery(c.SuccessionId)
            {
                ReviewStatus = QueryValues.Text(query["reviewStatus"]),
                Limit = QueryValues.Number(query["limit"]),
                Cursor = QueryValues.Text(query["cursor"]),
            },
            c.Ct).ConfigureAwait(false);
        return page.IsFailure
            ? page.ToProblem(c.Http)
            : TypedResults.Ok(new CursorResponse<AffectedAddressDto>(page.Value.Items, page.Value.NextCursor, page.Value.NextCursor is not null));
    }
}

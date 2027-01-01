using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Parties.Commands;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Parámetros de un endpoint sobre un lugar de llenado o una de sus zonas; <c>ZoneId</c> solo está en la ruta de una zona.</summary>
public readonly record struct FillingSiteCall
{
    public Guid PartyId { get; init; }

    public Guid EstablishmentId { get; init; }

    public Guid SiteId { get; init; }

    public Guid? ZoneId { get; init; }

    public HttpContext Http { get; init; }

    public ISender Sender { get; init; }

    internal FillingSiteRef Site => new(EstablishmentId, SiteId);

    internal PartyCall Party => new(PartyId, Http, Sender);
}

/// <summary>F-03 y F-04; el código solo cuenta al abrir.</summary>
public sealed record FillingSiteRequest(string? Code, string? KindCode, string? Name)
{
    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public FillingPointInput? Location { get; init; }

    /// <summary>La ubicación registrada donde está. Omitida, no cambia; nula, se quita.</summary>
    public Guid? LocationId
    {
        get;
        init
        {
            field = value;
            NamesLocation = true;
        }
    }

    public string? AccessReference { get; init; }

    public int? MaxSimultaneousContainers { get; init; }

    public bool AcceptsReefer { get; init; }

    public bool AcceptsDangerousGoods { get; init; }

    public IReadOnlyList<string?>? AcceptedDangerousGoodsCodes { get; init; }

    public string? ScheduleNotes { get; init; }

    public string? Observations { get; init; }

    private bool NamesLocation { get; init; }

    internal FillingSiteInput ToInput() => new(KindCode, Name)
    {
        ValidFrom = ValidFrom,
        ValidTo = ValidTo,
        Location = Location,
        LocationId = LocationId,
        OmitsLocationId = !NamesLocation,
        AccessReference = AccessReference,
        MaxSimultaneousContainers = MaxSimultaneousContainers,
        AcceptsReefer = AcceptsReefer,
        AcceptsDangerousGoods = AcceptsDangerousGoods,
        AcceptedDangerousGoodsCodes = AcceptedDangerousGoodsCodes,
        ScheduleNotes = ScheduleNotes,
        Observations = Observations,
    };
}

/// <summary>F-08 y F-09; el código solo cuenta al añadir.</summary>
public sealed record FillingZoneRequest(string? Code, string? Name, int? MaxSimultaneousContainers, string? Observations)
{
    internal FillingZoneInput ToInput() => new(Name, MaxSimultaneousContainers, Observations);
}

/// <summary>Lugares y zonas de llenado de una sede (F-01 a F-11 y F-15) y su consulta transversal (F-12 a F-14). Se escriben con la versión de la Party.</summary>
internal static class FillingSiteEndpoints
{
    public static void MapFillingSiteEndpoints(this RouteGroupBuilder parties)
    {
        const string Sites = "/{partyId:guid}/establishments/{partId:guid}/filling-sites";
        const string Site = "/{partyId:guid}/establishments/{establishmentId:guid}/filling-sites/{siteId:guid}";
        const string Zones = Site + "/zones";
        const string Zone = Zones + "/{zoneId:guid}";
        parties.MapGet(Sites, ListAsync).RequireAuthorization(MdmPolicies.Read);
        parties.MapPost(Sites, OpenAsync).RequireAuthorization(MdmPolicies.Update);
        parties.MapGet(Site, ([AsParameters] FillingSiteCall c) => PartyEndpoints.ReadAsync(c.Party, p => Find(p, c))).RequireAuthorization(MdmPolicies.Read);
        parties.MapPut(Site, ([AsParameters] FillingSiteCall c, [FromBody] FillingSiteRequest? body) =>
                PartyEndpoints.ChangeAsync(c.Party, version => new ChangeFillingSiteCommand(c.PartyId, version, c.Site, InputOf(body))))
            .RequireAuthorization(MdmPolicies.Update);
        parties.MapSiteTransition(Site + "/deactivate", EstablishmentTransition.Deactivate);
        parties.MapSiteTransition(Site + "/reactivate", EstablishmentTransition.Reactivate);
        parties.MapSiteTransition(Site, EstablishmentTransition.Close);

        parties.MapPost(Zones, AddZoneAsync).RequireAuthorization(MdmPolicies.Update);
        parties.MapGet(Zone, ([AsParameters] FillingSiteCall c) =>
                PartyEndpoints.ReadAsync(c.Party, p => Find(p, c)?.Zones.FirstOrDefault(z => z.Id == c.ZoneId)))
            .RequireAuthorization(MdmPolicies.Read);
        parties.MapPut(Zone, ([AsParameters] FillingSiteCall c, [FromBody] FillingZoneRequest? body) =>
                PartyEndpoints.ChangeAsync(c.Party, version => new ChangeFillingZoneCommand(c.PartyId, version, c.Site, ZoneOf(body)) { ZoneId = c.ZoneId!.Value }))
            .RequireAuthorization(MdmPolicies.Update);
        parties.MapZoneSwitch(Zone + "/deactivate", active: false);
        parties.MapZoneSwitch(Zone + "/reactivate", active: true);
    }

    public static void MapFillingSiteSearch(this IEndpointRouteBuilder app)
    {
        var sites = app.MapGroup("/api/v1/filling-sites").WithTags("Parties").RequireAuthorization(MdmPolicies.Read);
        sites.MapGet("/", SearchAsync);
        sites.MapGet("/batch", BatchAsync);
        sites.MapGet("/by-place/{placeId:guid}", ByPlaceAsync);
    }

    // F-01: sin status, todos, también los cerrados.
    private static Task<IResult> ListAsync([AsParameters] PartyPartCall c)
    {
        var status = QueryValues.Text(c.Http.Request.Query["status"]);
        return status is null or "active" or "inactive" or "closed"
            ? PartyEndpoints.ReadAsync(PartyOf(c), p => p.Establishments.FirstOrDefault(e => e.Id == c.PartId) is { } establishment
                ? new ItemsResponse<FillingSiteDto>([.. establishment.FillingSites.Where(s => status is null || string.Equals(s.Status, status, StringComparison.OrdinalIgnoreCase))])
                : null)
            : Task.FromResult(Problems.FromError(c.Http, ApplicationErrors.Validation.StatusInvalid));
    }

    // F-03
    private static Task<IResult> OpenAsync([AsParameters] PartyPartCall c, [FromBody] FillingSiteRequest? body) =>
        PartyEndpoints.AddAsync(PartyOf(c), $"establishments/{c.PartId}/filling-sites", version =>
            new OpenFillingSiteCommand(c.PartyId, version, c.PartId, InputOf(body)) { Code = body?.Code });

    // F-08
    private static Task<IResult> AddZoneAsync([AsParameters] FillingSiteCall c, [FromBody] FillingZoneRequest? body) =>
        PartyEndpoints.AddAsync(c.Party, $"establishments/{c.EstablishmentId}/filling-sites/{c.SiteId}/zones", version =>
            new AddFillingZoneCommand(c.PartyId, version, c.Site, ZoneOf(body)) { Code = body?.Code });

    // F-05 a F-07
    private static void MapSiteTransition(this RouteGroupBuilder parties, string route, EstablishmentTransition transition) =>
        parties.MapMethods(route, [transition == EstablishmentTransition.Close ? HttpMethods.Delete : HttpMethods.Post], ([AsParameters] FillingSiteCall c, [FromBody] ActionRequest? body) =>
                PartyEndpoints.ChangeAsync(c.Party, version => new ChangeFillingSiteStatusCommand(c.PartyId, version, c.Site, transition) { Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.Lifecycle);

    // F-10 y F-11
    private static void MapZoneSwitch(this RouteGroupBuilder parties, string route, bool active) =>
        parties.MapPost(route, ([AsParameters] FillingSiteCall c) =>
                PartyEndpoints.ChangeAsync(c.Party, version => new SetFillingZoneActiveCommand(c.PartyId, version, c.Site, c.ZoneId!.Value) { Active = active }))
            .RequireAuthorization(MdmPolicies.Lifecycle);

    // F-12
    private static async Task<IResult> SearchAsync([AsParameters] RootCall c)
    {
        if (LinkQueryRules.FirstUnreadable(c.Http) is { } unreadable)
        {
            return unreadable;
        }

        var query = c.Http.Request.Query;
        var page = await c.Sender.Send(
            new SearchFillingSitesQuery
            {
                PartyId = QueryValues.Id(query["partyId"]),
                EstablishmentId = QueryValues.Id(query["establishmentId"]),
                Code = QueryValues.Text(query["code"]),
                Status = QueryValues.Text(query["status"]),
                Limit = QueryValues.Number(query["limit"]),
                Cursor = QueryValues.Text(query["cursor"]),
            },
            c.Ct).ConfigureAwait(false);
        return PageOf(c.Http, page);
    }

    // F-13
    private static async Task<IResult> BatchAsync([AsParameters] RootCall c)
    {
        var ids = QueryValues.List(c.Http.Request.Query["ids"]).ConvertAll(QueryValues.Id);
        if (ids.Contains(null))
        {
            return Problems.FromError(c.Http, FillingSiteListErrors.IdsInvalid);
        }

        var found = await c.Sender.Send(new GetFillingSitesBatchQuery(ids.OfType<Guid>().ToHashSet()), c.Ct).ConfigureAwait(false);
        return found.IsFailure ? found.ToProblem(c.Http) : TypedResults.Ok(new ItemsResponse<FillingSiteDto>(found.Value));
    }

    // F-14
    private static async Task<IResult> ByPlaceAsync(Guid placeId, [AsParameters] RootCall c)
    {
        if (LinkQueryRules.FirstUnreadable(c.Http) is { } unreadable)
        {
            return unreadable;
        }

        var query = c.Http.Request.Query;
        var page = await c.Sender.Send(
            new ListFillingSitesByPlaceQuery(placeId, QueryValues.Number(query["limit"]), QueryValues.Text(query["cursor"])), c.Ct).ConfigureAwait(false);
        return PageOf(c.Http, page);
    }

    private static IResult PageOf(HttpContext http, Result<FillingSitePageDto> page) => page.IsFailure
        ? page.ToProblem(http)
        : TypedResults.Ok(new CursorResponse<FillingSiteDto>(page.Value.Items, page.Value.NextCursor, page.Value.HasMore));

    /// <summary>El lugar de la ruta, si está en esa sede.</summary>
    private static FillingSiteDto? Find(PartyDto party, FillingSiteCall c) =>
        party.Establishments.FirstOrDefault(e => e.Id == c.EstablishmentId)?.FillingSites.FirstOrDefault(s => s.Id == c.SiteId);

    private static FillingSiteInput InputOf(FillingSiteRequest? body) => body?.ToInput() ?? new FillingSiteInput(null, null);

    private static FillingZoneInput ZoneOf(FillingZoneRequest? body) => body?.ToInput() ?? new FillingZoneInput(null);

    private static PartyCall PartyOf(PartyPartCall c) => new(c.PartyId, c.Http, c.Sender);
}

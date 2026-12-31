using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Common;
using Mdm.Application.Locations;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Locations.Commands;
using Mdm.Application.Locations.DTOs;
using Mdm.Application.Locations.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Locations;

/// <summary>Parámetros comunes de un endpoint de ubicación.</summary>
public readonly record struct LocationCall(Guid LocationId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>Parámetros comunes de un endpoint de identificador.</summary>
public readonly record struct LocationIdentifierCall(Guid LocationId, Guid IdentifierId, HttpContext Http, ISender Sender)
{
    internal LocationCall Location => new(LocationId, Http, Sender);
}

/// <summary>LO-02 y LO-04; el código solo cuenta al registrar.</summary>
public sealed record LocationRequest(string? Code, string? Name, string? LocationTypeCode, string? CountryCode)
{
    public Guid? GeoPlaceId { get; init; }

    public LocationAddressInput? Address { get; init; }

    public GeoPointInput? Point { get; init; }

    public Guid? ParentLocationId { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    internal LocationInput ToInput() => new(Name, LocationTypeCode, CountryCode)
    {
        GeoPlaceId = GeoPlaceId,
        Address = Address,
        Point = Point,
        ParentLocationId = ParentLocationId,
        ValidFrom = ValidFrom,
        ValidTo = ValidTo,
    };
}

/// <summary>LO-12: la dirección para la que se proponen puntos.</summary>
public sealed record PointProposalRequest(string? CountryCode, Guid? GeoPlaceId, LocationAddressInput? Address);

/// <summary>
/// Ubicaciones del tenant (API-MDM-007, ADR-MDM-003). Usa los permisos de Organización: leer, crear, modificar y ciclo de vida. Toda
/// escritura menos el alta exige <c>If-Match</c>.
/// </summary>
public static class LocationEndpoints
{
    private const string Root = "/api/v1/locations";
    private const string One = "/{locationId:guid}";

    private static readonly string[] ListFilters = ["search", "locationTypeCode", "countryCode", "geoPlaceId", "status", "scheme"];

    public static IEndpointRouteBuilder MapLocationEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var locations = app.MapGroup(Root).WithTags("Locations");
        locations.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.Read);
        locations.MapPost("/", RegisterAsync).RequireAuthorization(MdmPolicies.Create).RequireRateLimiting(HttpHardening.CreatePolicy);
        locations.MapGet("/duplicate-candidates", FindSimilarAsync).RequireAuthorization(MdmPolicies.Read);
        locations.MapPost("/point-proposals", ProposePointsAsync).RequireAuthorization(MdmPolicies.Update).RequireRateLimiting(HttpHardening.GeocodePolicy);
        locations.MapGet(One, GetAsync).RequireAuthorization(MdmPolicies.Read);
        locations.MapPut(One, ([AsParameters] LocationCall c, [FromBody] LocationRequest? body) =>
            ChangeAsync(c, version => new ChangeLocationCommand(c.LocationId, version, InputOf(body)))).RequireAuthorization(MdmPolicies.Update);
        locations.MapSwitch(One + "/deactivate", active: false);
        locations.MapSwitch(One + "/activate", active: true);
        locations.MapGet(One + "/uses", ListUsesAsync).RequireAuthorization(MdmPolicies.Read);
        locations.MapPost(One + "/identifiers", AddIdentifierAsync).RequireAuthorization(MdmPolicies.Update);
        locations.MapPost(One + "/identifiers/{identifierId:guid}/end", ([AsParameters] LocationIdentifierCall c, [FromBody] EndValidityRequest? body) =>
            ChangeAsync(c.Location, version => new EndLocationIdentifierCommand(c.LocationId, version, c.IdentifierId) { ValidTo = body?.ValidTo, Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.Update);
        app.MapGet("/api/v1/catalogs/location-types", ListTypesAsync).WithTags("Locations").RequireAuthorization(MdmPolicies.Read);
        return app;
    }

    // LO-01
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var query = ReadList(c.Http.Request.Query);
        if (query.IsFailure)
        {
            return query.ToProblem(c.Http);
        }

        var page = await c.Sender.Send(query.Value, c.Ct).ConfigureAwait(false);
        if (page.IsFailure)
        {
            return page.Error == PartyListErrors.FilterRequired
                ? Problems.FromError(c.Http, page.Error, [new("requiredFilters", ListFilters)])
                : page.ToProblem(c.Http);
        }

        return TypedResults.Ok(new CursorResponse<LocationDto>(page.Value.Items, page.Value.NextCursor, page.Value.HasMore));
    }

    // LO-02
    private static async Task<IResult> RegisterAsync([AsParameters] RootCall c, [FromBody] LocationRequest? body)
    {
        var created = await c.Sender.Send(new RegisterLocationCommand(body?.Code, InputOf(body)), c.Ct).ConfigureAwait(false);
        return created.ToCreated(c.Http, w => new CreatedResource($"{Root}/{w.Id}", w.Version, new CreatedResponse(w.Id, w.Version)));
    }

    // LO-03: sin 304, porque el nombre del lugar y el de quien la contiene cambian sin que cambie su versión.
    private static async Task<IResult> GetAsync([AsParameters] LocationCall c)
    {
        var location = await c.Sender.Send(new GetLocationQuery(c.LocationId), c.Ct).ConfigureAwait(false);
        return location.IsFailure ? location.ToProblem(c.Http) : ETags.OkWithVersion(c.Http, location.Value.Version, location.Value);
    }

    // LO-07
    private static async Task<IResult> AddIdentifierAsync([AsParameters] LocationCall c, [FromBody] LocationIdentifierInput? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var written = await c.Sender.Send(
            new AddLocationIdentifierCommand(c.LocationId, precondition.Version, body ?? new LocationIdentifierInput(null, null)), c.Ct).ConfigureAwait(false);
        return written.ToCreated(
            c.Http, w => new CreatedResource($"{Root}/{c.LocationId}/identifiers/{w.Id}", w.Version, new CreatedResponse(w.Id, w.Version)));
    }

    // LO-09
    private static async Task<IResult> ListUsesAsync([AsParameters] LocationCall c)
    {
        var uses = await c.Sender.Send(new ListLocationUsesQuery(c.LocationId), c.Ct).ConfigureAwait(false);
        return uses.IsFailure ? uses.ToProblem(c.Http) : TypedResults.Ok(new ItemsResponse<LocationUseDto>(uses.Value));
    }

    // LO-10
    private static async Task<IResult> FindSimilarAsync([AsParameters] RootCall c)
    {
        var query = c.Http.Request.Query;
        (string Name, Func<string?, bool> IsReadable, string Error)[] rules =
        [
            ("latitude", v => QueryValues.Decimal(v) is not null, LocationErrors.Validation.LatitudeInvalid),
            ("longitude", v => QueryValues.Decimal(v) is not null, LocationErrors.Validation.LongitudeInvalid),
            ("geoPlaceId", v => QueryValues.Id(v) is not null, AddressErrors.Validation.GeoPlaceIdInvalid),
            ("excludeId", v => QueryValues.Id(v) is not null, DomainErrors.Validation.IdRequired),
        ];
        if (Array.Find(rules, r => QueryValues.Text(query[r.Name]) is { } raw && !r.IsReadable(raw)).Error is { } error)
        {
            return Problems.FromError(c.Http, error);
        }

        var found = await c.Sender.Send(
            new FindSimilarLocationsQuery(new LocationLikeness(QueryValues.Text(query["countryCode"]) ?? string.Empty)
            {
                GeoPlaceId = QueryValues.Id(query["geoPlaceId"]),
                Name = QueryValues.Text(query["name"])?.Trim(),
                Line1 = QueryValues.Text(query["line1"])?.Trim(),
                Latitude = QueryValues.Decimal(query["latitude"]),
                Longitude = QueryValues.Decimal(query["longitude"]),
                ExcludeId = QueryValues.Id(query["excludeId"]),
            }),
            c.Ct).ConfigureAwait(false);
        return found.IsFailure ? found.ToProblem(c.Http) : TypedResults.Ok(new ItemsResponse<LocationCandidateDto>(found.Value));
    }

    // LO-12: es POST para que la dirección no quede en la URL. No escribe nada.
    private static async Task<IResult> ProposePointsAsync([AsParameters] RootCall c, [FromBody] PointProposalRequest? body)
    {
        var found = await c.Sender.Send(new ProposePointsQuery(body?.CountryCode, body?.GeoPlaceId, body?.Address ?? new LocationAddressInput(null)), c.Ct).ConfigureAwait(false);
        return found.IsFailure ? found.ToProblem(c.Http) : TypedResults.Ok(found.Value);
    }

    // LO-11
    private static async Task<IResult> ListTypesAsync([AsParameters] RootCall c)
    {
        var raw = QueryValues.Text(c.Http.Request.Query["includeInactive"]);
        if (raw is not null && QueryValues.Flag(raw) is null)
        {
            return Problems.FromError(c.Http, ApplicationErrors.Validation.IncludeInactiveInvalid);
        }

        var types = await c.Sender.Send(new ListLocationTypesQuery(QueryValues.Flag(raw) ?? false), c.Ct).ConfigureAwait(false);
        return types.IsFailure ? types.ToProblem(c.Http) : ETags.OkOrNotModifiedByContent(c.Http, new ItemsResponse<LocationTypeDto>(types.Value));
    }

    // LO-05 y LO-06
    private static void MapSwitch(this RouteGroupBuilder locations, string route, bool active) =>
        locations.MapPost(route, ([AsParameters] LocationCall c, [FromBody] ActionRequest? body) =>
                ChangeAsync(c, version => new SetLocationActiveCommand(c.LocationId, version, active) { Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.Lifecycle);

    /// <summary>Lee la precondición y manda la escritura: 204 con el nuevo <c>ETag</c>.</summary>
    private static async Task<IResult> ChangeAsync(LocationCall c, Func<long, IRequest<Result<LocationWritten>>> command)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var written = await c.Sender.Send(command(precondition.Version), c.Ct).ConfigureAwait(false);
        return written.IsFailure ? written.ToProblem(c.Http) : Result<long>.Success(written.Value.Version).ToNoContent(c.Http);
    }

    private static LocationInput InputOf(LocationRequest? body) => body?.ToInput() ?? new LocationInput(null, null, null);

    private static Result<ListLocationsQuery> ReadList(IQueryCollection query)
    {
        (string Name, Func<string?, bool> IsReadable, string Error)[] rules =
        [
            ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid),
            ("geoPlaceId", v => QueryValues.Id(v) is not null, AddressErrors.Validation.GeoPlaceIdInvalid),
            ("externalSystemId", v => QueryValues.Id(v) is not null, LocationErrors.Validation.ExternalSystemIdInvalid),
        ];
        if (Array.Find(rules, r => QueryValues.Text(query[r.Name]) is { } raw && !r.IsReadable(raw)).Error is { } error)
        {
            return Result<ListLocationsQuery>.Failure(error);
        }

        return Result<ListLocationsQuery>.Success(new ListLocationsQuery
        {
            Search = QueryValues.Text(query["search"]),
            LocationTypeCode = QueryValues.Text(query["locationTypeCode"]),
            CountryCode = QueryValues.Text(query["countryCode"]),
            GeoPlaceId = QueryValues.Id(query["geoPlaceId"]),
            Status = QueryValues.Text(query["status"]),
            Scheme = QueryValues.Text(query["scheme"]),
            IdentifierValue = QueryValues.Text(query["identifierValue"]),
            ExternalSystemId = QueryValues.Id(query["externalSystemId"]),
            Limit = QueryValues.Number(query["limit"]),
            Cursor = QueryValues.Text(query["cursor"]),
        });
    }
}

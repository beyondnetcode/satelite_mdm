using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Common;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Names;
using Mdm.Application.Geography.Places;
using Mdm.Application.Geography.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Endpoints.Reference;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Geography;

/// <summary>Parámetros comunes de un endpoint de lugar.</summary>
public readonly record struct PlaceCall(Guid PlaceId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>Cuerpo de PL-12.</summary>
public sealed record MovePlaceBody(Guid? NewParentId, string? Reason);

/// <summary>Cuerpo de CD-02.</summary>
public sealed record PlaceCodeBody(string? SchemeCode, string? Value, string? SourceCode)
{
    public DateOnly? ValidFrom { get; init; }

    public string? SourceVersion { get; init; }
}

/// <summary>
/// Lugares de API-MDM-003: en lectura (D-075), CO-05, CO-08, PL-01, PL-02, PL-04, PL-06, CD-01 y SC-01; en escritura, sus nombres (PL-05, PL-07 y
/// PL-08, D-079), registrarlos (PL-03), desactivarlos o reactivarlos (PL-09 y PL-10) y añadirles un código (CD-02), que piden mantener, y moverlos
/// (PL-12), que pide aprobar (D-117). Escribir pide además ser el tenant interno. Son de la plataforma (D-069):
/// los lee cualquier tenant con el scope de Geografía.
/// </summary>
public static class PlaceEndpoints
{
    private const string FullView = "full";
    private const string PathView = "path";
    private const string MinimalView = "minimal";

    private static readonly string[] SearchFilters = ["name", "code", "pathPrefix", "parentId", "countryCode"];

    public static IEndpointRouteBuilder MapPlaceEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var geo = app.MapGroup("/api/v1/geo");
        geo.MapGet("/countries/{countryCode:regex(^[A-Z]{{2}}$)}/territorial-schema", GetTerritorialSchemaAsync)
            .WithTags("Countries").RequireAuthorization(MdmPolicies.GeographyRead);
        geo.MapGet("/countries/{countryCode:regex(^[A-Z]{{2}}$)}/address-format", GetAddressFormatAsync)
            .WithTags("Countries").RequireAuthorization(MdmPolicies.GeographyRead);

        geo.MapGet("/code-schemes", ListCodeSchemesAsync).WithTags("CodeSchemes").RequireAuthorization(MdmPolicies.GeographyRead);
        geo.MapGet("/sources", ListSourcesAsync).WithTags("Catalogs").RequireAuthorization(MdmPolicies.GeographyRead);

        var places = geo.MapGroup("/places").WithTags("Places").RequireAuthorization(MdmPolicies.GeographyRead);
        places.MapGet("/", SearchAsync);
        places.MapGet("/resolve", ResolveAsync);
        places.MapGet("/{placeId:guid}", GetAsync);
        places.MapGet("/{placeId:guid}/names", ListNamesAsync);
        places.MapGet("/{placeId:guid}/codes", ListCodesAsync);

        // Fuera del grupo: escribir pide mantener, no además leer.
        var writes = app.MapGroup("/api/v1/geo/places").WithTags("Places").RequireAuthorization(MdmPolicies.GeographyMaintain);
        writes.MapPut("/{placeId:guid}/official-name", ([AsParameters] PlaceCall c, [FromBody] OfficialNameBody? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new CorrectOfficialNameCommand(c.PlaceId, v, body?.LanguageCode, body?.OfficialName) { Reason = body?.Reason }));
        writes.MapPost("/{placeId:guid}/names", AddNameAsync);
        writes.MapPost("/{placeId:guid}/names/{nameId:guid}/expire", ([AsParameters] PlaceCall c, Guid nameId, [FromBody] EndValidityRequest? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new ExpirePlaceNameCommand(c.PlaceId, v, nameId) { ValidTo = body?.ValidTo, Reason = body?.Reason }));
        writes.MapPost("/{placeId:guid}/deactivate", ([AsParameters] PlaceCall c, [FromBody] ActionRequest? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new DeactivatePlaceCommand(c.PlaceId, v, body?.Reason)));
        writes.MapPost("/{placeId:guid}/reactivate", ([AsParameters] PlaceCall c, [FromBody] ActionRequest? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new ReactivatePlaceCommand(c.PlaceId, v, body?.Reason)));
        writes.MapPost("/", RegisterAsync);
        writes.MapPost("/{placeId:guid}/codes", AddCodeAsync);
        app.MapPost("/api/v1/geo/places/{placeId:guid}/move", ([AsParameters] PlaceCall c, [FromBody] MovePlaceBody? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new MovePlaceCommand(c.PlaceId, v, body?.NewParentId, body?.Reason)))
            .WithTags("Places").RequireAuthorization(MdmPolicies.GeographyApprove);
        return app;
    }

    // CO-05
    private static async Task<IResult> GetTerritorialSchemaAsync([AsParameters] CountryCall c)
    {
        var schema = await c.Sender.Send(new GetTerritorialSchemaQuery(c.CountryCode), c.Ct).ConfigureAwait(false);
        return schema.IsFailure
            ? schema.ToProblem(c.Http)
            : ETags.OkOrNotModified(c.Http, schema.Value.Version, TerritorialSchemaDetailResponse.From(schema.Value));
    }

    // CO-08
    private static async Task<IResult> GetAddressFormatAsync([AsParameters] CountryCall c)
    {
        var format = await c.Sender.Send(new GetAddressFormatQuery(c.CountryCode), c.Ct).ConfigureAwait(false);
        return format.IsFailure
            ? format.ToProblem(c.Http)
            : ETags.OkOrNotModified(c.Http, format.Value.Version, AddressFormatResponse.From(format.Value));
    }

    // PL-01
    private static async Task<IResult> SearchAsync([AsParameters] RootCall c)
    {
        var query = ReadSearch(c.Http.Request.Query);
        if (query.IsFailure)
        {
            return query.ToProblem(c.Http);
        }

        var page = await c.Sender.Send(query.Value, c.Ct).ConfigureAwait(false);
        if (page.IsFailure)
        {
            return page.Error == PartyListErrors.FilterRequired
                ? Problems.FromError(c.Http, page.Error, [new("requiredFilters", SearchFilters)])
                : page.ToProblem(c.Http);
        }

        var items = page.Value.Items.Select(p => PlaceSummaryResponse.From(p, query.Value.View == PathView)).ToList();
        if (page.Value.TotalCount is not { } total)
        {
            return TypedResults.Ok(new CursorResponse<PlaceSummaryResponse>(items, page.Value.NextCursor, page.Value.NextCursor is not null));
        }

        // ADR-0261 D6: la paginación por desplazamiento está en retirada.
        c.Http.Response.Headers["Deprecation"] = "true";
        var size = query.Value.PageSize ?? ListPlacesQuery.DefaultPageSize;
        return TypedResults.Ok(new PagedResponse<PlaceSummaryResponse>(items, query.Value.Page ?? 1, size, total, (int)Math.Ceiling(total / (double)size)));
    }

    // PL-02
    private static async Task<IResult> ResolveAsync([AsParameters] RootCall c)
    {
        var query = c.Http.Request.Query;
        var view = ReadView(query);
        if (view.IsFailure)
        {
            return view.ToProblem(c.Http);
        }

        var found = await c.Sender.Send(
            new ResolvePlaceQuery(query["value"], QueryValues.Text(query["scheme"]), view.Value.AsOf, view.Value.Name == FullView), c.Ct).ConfigureAwait(false);
        if (found.IsFailure)
        {
            return found.ToProblem(c.Http);
        }

        if (found.Value is not { Place: { } place, MatchedCode: { } code })
        {
            return Problems.FromError(c.Http, DomainErrors.Geography.CodeAmbiguous, [new("candidateSchemes", found.Value.CandidateSchemes)]);
        }

        return TypedResults.Ok(new PlaceResolutionResponse(
            Shape(place, view.Value.Name), new ResolutionResponse(OfficialCodeResponse.From(code), place.Node.Self.Status) { Successors = place.Successors }));
    }

    // PL-04
    private static async Task<IResult> GetAsync([AsParameters] PlaceCall c)
    {
        var view = ReadView(c.Http.Request.Query);
        if (view.IsFailure)
        {
            return view.ToProblem(c.Http);
        }

        var place = await c.Sender.Send(new GetPlaceQuery(c.PlaceId, view.Value.AsOf, view.Value.Name == FullView), c.Ct).ConfigureAwait(false);
        return place.IsFailure
            ? place.ToProblem(c.Http)
            : ETags.OkOrNotModified(c.Http, place.Value.Node.Version, Shape(place.Value, view.Value.Name));
    }

    // PL-06
    private static Task<IResult> ListNamesAsync([AsParameters] PlaceCall c) => ListPartsAsync(c, p => p.Names, PlaceNameResponse.From);

    // PL-03
    private static async Task<IResult> RegisterAsync([AsParameters] RootCall c, [FromBody] RegisterPlaceCommand? body)
    {
        var registered = await c.Sender.Send(body ?? new RegisterPlaceCommand(null, null, null), c.Ct).ConfigureAwait(false);
        return GeographyWrites.Created(c.Http, registered, "/api/v1/geo/places");
    }

    // CD-02
    private static async Task<IResult> AddCodeAsync([AsParameters] PlaceCall c, [FromBody] PlaceCodeBody? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var command = new AddPlaceCodeCommand(c.PlaceId, precondition.Version, new CodeRefDto(body?.SchemeCode ?? string.Empty, body?.Value ?? string.Empty))
        {
            ValidFrom = body?.ValidFrom,
            SourceCode = body?.SourceCode,
            SourceVersion = body?.SourceVersion,
        };
        return GeographyWrites.Created(c.Http, await c.Sender.Send(command, c.Ct).ConfigureAwait(false), $"/api/v1/geo/places/{c.PlaceId}/codes");
    }

    // PL-07: el ETag es la versión del lugar.
    private static async Task<IResult> AddNameAsync([AsParameters] PlaceCall c, [FromBody] PlaceNameInput? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var added = await c.Sender.Send(new AddPlaceNameCommand(c.PlaceId, precondition.Version, body ?? new PlaceNameInput(null, null, null)), c.Ct).ConfigureAwait(false);
        return GeographyWrites.Created(c.Http, added, $"/api/v1/geo/places/{c.PlaceId}/names");
    }

    // CD-01
    private static Task<IResult> ListCodesAsync([AsParameters] PlaceCall c) => ListPartsAsync(c, p => p.Codes, OfficialCodeResponse.From);

    private static async Task<IResult> ListPartsAsync<TDto, TResponse>(PlaceCall c, Func<PlaceDto, IReadOnlyList<TDto>> parts, Func<TDto, TResponse> map)
    {
        var place = await c.Sender.Send(new GetPlaceQuery(c.PlaceId, Full: true), c.Ct).ConfigureAwait(false);
        return place.IsFailure
            ? place.ToProblem(c.Http)
            : ETags.OkOrNotModified(c.Http, place.Value.Node.Version, new ListResponse<TResponse>([.. parts(place.Value).Select(map)]));
    }

    // SC-01
    private static async Task<IResult> ListCodeSchemesAsync([AsParameters] RootCall c)
    {
        var query = c.Http.Request.Query;
        var inactive = QueryValues.Flag(query["includeInactive"]);
        if (QueryValues.Text(query["includeInactive"]) is not null && inactive is null)
        {
            return Problems.FromError(c.Http, ApplicationErrors.Validation.IncludeInactiveInvalid);
        }

        var schemes = await c.Sender.Send(
            new ListCodeSchemesQuery(QueryValues.Text(query["countryCode"]), QueryValues.Text(query["appliesTo"]), inactive ?? false), c.Ct).ConfigureAwait(false);
        return schemes.IsFailure ? schemes.ToProblem(c.Http) : ETags.OkOrNotModifiedByContent(c.Http, new ListResponse<CodeSchemeDto>(schemes.Value));
    }

    private static async Task<IResult> ListSourcesAsync([AsParameters] RootCall c)
    {
        var sources = await c.Sender.Send(new ListSourcesQuery(), c.Ct).ConfigureAwait(false);
        return sources.IsFailure ? sources.ToProblem(c.Http) : ETags.OkOrNotModifiedByContent(c.Http, new ListResponse<SourceDto>(sources.Value));
    }

    private static object Shape(PlaceDto place, string view) => view switch
    {
        MinimalView => new PlaceMinimalResponse(place.Node),
        FullView => new PlaceFullResponse(place),
        _ => new PlacePathResponse(place),
    };

    private static Result<ViewRequest> ReadView(IQueryCollection query)
    {
        var name = QueryValues.Text(query["view"]) ?? PathView;
        if (name is not (MinimalView or PathView or FullView))
        {
            return Result<ViewRequest>.Failure(PlaceQueryErrors.ViewInvalid);
        }

        var asOf = QueryValues.Date(query["asOf"]);
        return QueryValues.Text(query["asOf"]) is not null && asOf is null
            ? Result<ViewRequest>.Failure(PartyErrors.Validation.DateInvalid)
            : Result<ViewRequest>.Success(new ViewRequest(name, asOf));
    }

    /// <summary>Un valor ilegible es un 400 con su campo, no un fallo genérico de enlace.</summary>
    private static Result<ListPlacesQuery> ReadSearch(IQueryCollection query)
    {
        (string Name, Func<string?, bool> IsReadable, string Error)[] rules =
        [
            ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid),
            ("page", v => QueryValues.Number(v) is not null, ApplicationErrors.Validation.PageInvalid),
            ("pageSize", v => QueryValues.Number(v) is not null, ApplicationErrors.Validation.PageSizeInvalid),
            ("level", v => QueryValues.Number(v) is not null, PlaceQueryErrors.LevelInvalid),
            ("parentId", v => QueryValues.Id(v) is not null, PlaceQueryErrors.ParentInvalid),
            ("asOf", v => QueryValues.Date(v) is not null, PartyErrors.Validation.DateInvalid),
            ("usableForAddresses", v => QueryValues.Flag(v) is not null, PlaceQueryErrors.UsableInvalid),
        ];
        if (Array.Find(rules, r => QueryValues.Text(query[r.Name]) is { } raw && !r.IsReadable(raw)).Error is { } error)
        {
            return Result<ListPlacesQuery>.Failure(error);
        }

        return Result<ListPlacesQuery>.Success(new ListPlacesQuery
        {
            Name = QueryValues.Text(query["name"]),
            NameMatch = QueryValues.Text(query["nameMatch"]),
            SchemeCode = QueryValues.Text(query["scheme"]),
            Code = QueryValues.Text(query["code"]),
            PathPrefix = QueryValues.Text(query["pathPrefix"]),
            ParentId = QueryValues.Id(query["parentId"]),
            CountryCode = QueryValues.Text(query["countryCode"]),
            Type = QueryValues.Text(query["type"]),
            Level = QueryValues.Number(query["level"]),
            Statuses = QueryValues.List(query["status"]),
            UsableForAddresses = QueryValues.Flag(query["usableForAddresses"]) ?? false,
            AsOf = QueryValues.Date(query["asOf"]),
            View = QueryValues.Text(query["view"]),
            SortBy = QueryValues.Text(query["sortBy"]),
            SortOrder = QueryValues.Text(query["sortOrder"]),
            Limit = QueryValues.Number(query["limit"]),
            Cursor = QueryValues.Text(query["cursor"]),
            Page = QueryValues.Number(query["page"]),
            PageSize = QueryValues.Number(query["pageSize"]),
        });
    }

    private sealed record ViewRequest(string Name, DateOnly? AsOf);
}

using MediatR;
using Mdm.Application.Common;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Endpoints.Organization;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Geography;

/// <summary>Parámetros de TL-07.</summary>
public readonly record struct TradeLocationCodeCall(string UnLocode, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>
/// Puertos y demás lugares UN/LOCODE (API-MDM-003 §3.6), en lectura: TL-01, TL-03 y TL-07. Llegan por importación (<see cref="GeoImportEndpoints"/>).
/// </summary>
public static class TradeLocationEndpoints
{
    private static readonly string[] SearchFilters = ["countryCode", "unLocode", "name"];

    public static IEndpointRouteBuilder MapTradeLocationEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var trade = app.MapGroup("/api/v1/geo/trade-locations").WithTags("TradeLocations").RequireAuthorization(MdmPolicies.GeographyRead);
        trade.MapGet("/", SearchAsync);
        trade.MapGet("/{placeId:guid}", GetAsync);
        app.MapGet("/api/v1/internal/trade-locations/{unLocode}", GetByCodeAsync).WithTags("TradeLocations").RequireAuthorization(MdmPolicies.GeographyRead);
        return app;
    }

    // TL-01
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
                ? Problems.FromError(c.Http, page.Error, [new("requiredFilters", SearchFilters), new("minLength", 3)])
                : page.ToProblem(c.Http);
        }

        return TypedResults.Ok(new CursorResponse<PlaceSummaryResponse>(
            [.. page.Value.Items.Select(p => PlaceSummaryResponse.From(p, withAncestors: false))], page.Value.NextCursor, page.Value.NextCursor is not null));
    }

    // TL-03
    private static async Task<IResult> GetAsync([AsParameters] PlaceCall c)
    {
        var place = await c.Sender.Send(new GetTradeLocationQuery(c.PlaceId), c.Ct).ConfigureAwait(false);
        return Detail(c.Http, place);
    }

    // TL-07
    private static async Task<IResult> GetByCodeAsync([AsParameters] TradeLocationCodeCall c)
    {
        c.Http.Response.Headers.CacheControl = "private, max-age=0, must-revalidate";
        var place = await c.Sender.Send(new GetTradeLocationByCodeQuery(c.UnLocode), c.Ct).ConfigureAwait(false);
        return Detail(c.Http, place);
    }

    private static IResult Detail(HttpContext http, Result<PlaceDto> place) => place.IsFailure
        ? place.ToProblem(http)
        : ETags.OkOrNotModified(http, place.Value.Node.Version, new TradeLocationDetailResponse(place.Value));

    private static Result<SearchTradeLocationsQuery> ReadSearch(IQueryCollection query)
    {
        (string Name, Func<string?, bool> IsReadable, string Error)[] rules =
        [
            ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid),
            ("asOf", v => QueryValues.Date(v) is not null, PartyErrors.Validation.DateInvalid),
            ("usableInTradeDocuments", v => QueryValues.Flag(v) is not null, TradeLocationErrors.UsableInvalid),
            // Se acepta y se comprueba, pero aún no hay lugares propios que incluir.
            ("includeSites", v => QueryValues.Flag(v) is not null, TradeLocationErrors.IncludeSitesInvalid),
        ];
        if (Array.Find(rules, r => QueryValues.Text(query[r.Name]) is { } raw && !r.IsReadable(raw)).Error is { } error)
        {
            return Result<SearchTradeLocationsQuery>.Failure(error);
        }

        return Result<SearchTradeLocationsQuery>.Success(new SearchTradeLocationsQuery
        {
            CountryCode = QueryValues.Text(query["countryCode"]),
            UnLocode = QueryValues.Text(query["unLocode"]),
            Name = QueryValues.Text(query["name"]),
            Functions = QueryValues.List(query["function"]),
            UneceStatus = QueryValues.Text(query["uneceStatus"]),
            UsableInTradeDocuments = QueryValues.Flag(query["usableInTradeDocuments"]),
            Origin = QueryValues.Text(query["origin"]),
            AsOf = QueryValues.Date(query["asOf"]),
            Limit = QueryValues.Number(query["limit"]),
            Cursor = QueryValues.Text(query["cursor"]),
        });
    }
}

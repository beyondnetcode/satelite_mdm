using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.PostalZones;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Endpoints.Organization;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Geography;

/// <summary>Cuerpo de PZ-02.</summary>
public sealed record PostalZoneBody(string? CountryCode, string? Code, IReadOnlyList<Guid>? PlaceIds, string? SourceCode)
{
    public DateOnly? ValidFrom { get; init; }

    public string? SourceVersion { get; init; }
}

/// <summary>Cuerpo de PZ-04.</summary>
public sealed record PostalZonePlacesBody(IReadOnlyList<Guid>? PlaceIds);

/// <summary>Zona postal publicada (<c>PostalZone</c>).</summary>
public sealed record PostalZoneResponse(Guid Id, string CountryCode, string Code, DateOnly ValidFrom, DateOnly? ValidTo, bool IsCurrent)
{
    public IReadOnlyList<PlaceRefDto> Places { get; init; } = [];

    public required SourceRefDto Source { get; init; }

    public required LicenseDto License { get; init; }

    public long Version { get; init; }

    public DateTimeOffset? CreatedAt { get; init; }

    public string? CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }

    public static PostalZoneResponse From(PostalZoneDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        return new PostalZoneResponse(dto.Id, dto.CountryCode, dto.Code, dto.ValidFrom, dto.ValidTo, dto.IsCurrent)
        {
            Places = dto.Places,
            Source = dto.Source,
            License = dto.License,
            Version = dto.Version,
            CreatedAt = dto.Audit.CreatedAt,
            CreatedBy = dto.Audit.CreatedBy,
            UpdatedAt = dto.Audit.UpdatedAt,
            UpdatedBy = dto.Audit.UpdatedBy,
        };
    }
}

/// <summary>Parámetros comunes de un endpoint de zona postal.</summary>
public readonly record struct PostalZoneCall(Guid PostalZoneId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>Zonas postales (API-MDM-003): PZ-01 a PZ-05. Son de la plataforma: cambiarlas pide mantener Geografía y ser el tenant interno.</summary>
public static class PostalZoneEndpoints
{
    private const string Root = "/api/v1/geo/postal-zones";
    private const string One = "/{postalZoneId:guid}";
    private const int MinCode = 3;

    private static readonly string[] ListFilters = ["countryCode", "placeId", "code"];

    public static IEndpointRouteBuilder MapPostalZoneEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var zones = app.MapGroup(Root).WithTags("PostalZones");
        zones.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        zones.MapPost("/", RegisterAsync).RequireAuthorization(MdmPolicies.GeographyMaintain);
        zones.MapGet(One, GetAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        zones.MapPut(One + "/places", ([AsParameters] PostalZoneCall c, [FromBody] PostalZonePlacesBody? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new ReplacePostalZonePlacesCommand(c.PostalZoneId, v, body?.PlaceIds))).RequireAuthorization(MdmPolicies.GeographyMaintain);
        zones.MapPost(One + "/expire", ([AsParameters] PostalZoneCall c, [FromBody] EndValidityRequest? body) =>
            GeographyWrites.ChangeAsync(c.Http, c.Sender, v => new ExpirePostalZoneCommand(c.PostalZoneId, v) { ValidTo = body?.ValidTo, Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.GeographyMaintain);
        return app;
    }

    // PZ-01
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var query = c.Http.Request.Query;
        var unreadable = GeographyWrites.FirstUnreadable(
            query,
            ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid),
            ("placeId", v => QueryValues.Id(v) is not null, DomainErrors.Validation.IdRequired),
            ("currentOnly", v => QueryValues.Flag(v) is not null, PostalZoneErrors.CurrentOnlyInvalid));
        if (unreadable is not null)
        {
            return Problems.FromError(c.Http, unreadable);
        }

        var page = await c.Sender.Send(
            new ListPostalZonesQuery
            {
                CountryCode = QueryValues.Text(query["countryCode"]),
                Code = QueryValues.Text(query["code"]),
                PlaceId = QueryValues.Id(query["placeId"]),
                CurrentOnly = QueryValues.Flag(query["currentOnly"]) ?? false,
                Limit = QueryValues.Number(query["limit"]),
                Cursor = QueryValues.Text(query["cursor"]),
            },
            c.Ct).ConfigureAwait(false);
        if (page.IsFailure)
        {
            return page.Error == PartyListErrors.FilterRequired
                ? Problems.FromError(c.Http, page.Error, [new("requiredFilters", ListFilters), new("minLength", MinCode)])
                : page.ToProblem(c.Http);
        }

        return TypedResults.Ok(new CursorResponse<PostalZoneResponse>(
            [.. page.Value.Items.Select(PostalZoneResponse.From)], page.Value.NextCursor, page.Value.NextCursor is not null));
    }

    // PZ-02
    private static async Task<IResult> RegisterAsync([AsParameters] RootCall c, [FromBody] PostalZoneBody? body)
    {
        var registered = await c.Sender.Send(
            new RegisterPostalZoneCommand(body?.CountryCode, body?.Code, body?.PlaceIds, body?.SourceCode) { ValidFrom = body?.ValidFrom, SourceVersion = body?.SourceVersion },
            c.Ct).ConfigureAwait(false);
        return GeographyWrites.Created(c.Http, registered, Root);
    }

    // PZ-03: sin 304, porque el nombre de sus lugares cambia sin que cambie su versión.
    private static async Task<IResult> GetAsync([AsParameters] PostalZoneCall c)
    {
        var zone = await c.Sender.Send(new GetPostalZoneQuery(c.PostalZoneId), c.Ct).ConfigureAwait(false);
        return zone.IsFailure ? zone.ToProblem(c.Http) : ETags.OkWithVersion(c.Http, zone.Value.Version, PostalZoneResponse.From(zone.Value));
    }
}

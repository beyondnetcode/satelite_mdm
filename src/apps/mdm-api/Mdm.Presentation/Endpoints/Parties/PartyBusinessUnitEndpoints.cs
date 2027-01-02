using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Parties.Commands;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.BusinessUnits;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>BU-03.</summary>
public sealed record AssignBusinessUnitRequest(string? BusinessUnitCode, DateOnly? ValidFrom, DateOnly? ValidTo)
{
    public string? Observations { get; init; }

    public IReadOnlyList<SystemUseInput?>? Systems { get; init; }
}

/// <summary>BU-04. La unidad y el «desde» no se editan: se leen para rechazarlos.</summary>
public sealed record ChangeBusinessUnitAssignmentRequest(DateOnly? ValidTo, string? Observations, IReadOnlyList<SystemUseInput?>? Systems)
{
    /// <summary>Primer día en que ya no se usan los sistemas que se quitan; sin él, hoy o su alta, lo que llegue después.</summary>
    public DateOnly? RemovedOn { get; init; }

    public string? BusinessUnitCode { get; init; }

    public DateOnly? ValidFrom { get; init; }

    internal string? FirstNotAllowed()
    {
        if (BusinessUnitCode is not null)
        {
            return "businessUnitCode";
        }

        return ValidFrom is null ? null : "validFrom";
    }
}

/// <summary>Unidades de negocio de una empresa del grupo (BU-01 a BU-05) y su consulta transversal (BU-06). Se escriben con la versión de la Party.</summary>
internal static class PartyBusinessUnitEndpoints
{
    public static void MapPartyBusinessUnitEndpoints(this RouteGroupBuilder parties)
    {
        const string Assignments = "/{partyId:guid}/business-units";
        const string Assignment = Assignments + "/{partId:guid}";
        parties.MapGet(Assignments, ListAsync).RequireAuthorization(MdmPolicies.Read);
        parties.MapGet(Assignment, GetAsync).RequireAuthorization(MdmPolicies.Read);
        parties.MapPost(Assignments, AssignAsync).RequireAuthorization(MdmPolicies.Update);
        parties.MapPut(Assignment, ChangeAsync).RequireAuthorization(MdmPolicies.Update);
        parties.MapPost(Assignment + "/end", ([AsParameters] PartyPartCall c, [FromBody] EndValidityRequest? body) =>
                PartyEndpoints.ChangeAsync(PartyOf(c), version =>
                    new EndBusinessUnitAssignmentCommand(c.PartyId, version, c.PartId) { ValidTo = body?.ValidTo, Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.Update);
    }

    public static void MapBusinessUnitAssignmentSearch(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/v1/business-unit-assignments", SearchAsync).WithTags("Parties").RequireAuthorization(MdmPolicies.ServiceLinkRead);

    // BU-01
    private static async Task<IResult> ListAsync([AsParameters] PartyCall c)
    {
        if (LinkQueryRules.FirstUnreadable(c.Http) is { } unreadable)
        {
            return unreadable;
        }

        var query = c.Http.Request.Query;
        var found = await c.Sender.Send(
            new ListPartyBusinessUnitsQuery(c.PartyId, QueryValues.Text(query["status"]), QueryValues.Date(query["asOf"])), c.Ct).ConfigureAwait(false);
        return found.IsFailure
            ? found.ToProblem(c.Http)
            : ETags.OkOrNotModifiedWeak(c.Http, TagOf(found.Value), new ItemsResponse<PartyBusinessUnitDto>(found.Value.Items));
    }

    // BU-02
    private static async Task<IResult> GetAsync([AsParameters] PartyPartCall c)
    {
        var found = await c.Sender.Send(new GetPartyBusinessUnitQuery(c.PartyId, c.PartId), c.Ct).ConfigureAwait(false);
        return found.IsFailure ? found.ToProblem(c.Http) : ETags.OkOrNotModifiedWeak(c.Http, TagOf(found.Value), found.Value.Items[0]);
    }

    // BU-03
    private static Task<IResult> AssignAsync([AsParameters] PartyCall c, [FromBody] AssignBusinessUnitRequest? body) =>
        PartyEndpoints.AddAsync(c, "business-units", version => new AssignBusinessUnitCommand(
            c.PartyId, version, body?.BusinessUnitCode, new AssignmentInput(body?.ValidTo, body?.Observations, body?.Systems))
        {
            ValidFrom = body?.ValidFrom,
        });

    // BU-04
    private static async Task<IResult> ChangeAsync([AsParameters] PartyPartCall c, [FromBody] ChangeBusinessUnitAssignmentRequest? body)
    {
        if (body?.FirstNotAllowed() is { } field)
        {
            return ETags.ReadIfMatch(c.Http).Failure ?? LinkQueryRules.FieldProblem(c.Http, BusinessUnitErrors.Validation.FieldNotAllowed, field);
        }

        var input = new AssignmentInput(body?.ValidTo, body?.Observations, body?.Systems) { RemovedOn = body?.RemovedOn };
        return await PartyEndpoints.ChangeAsync(
            PartyOf(c), version => new ChangeBusinessUnitAssignmentCommand(c.PartyId, version, c.PartId, input)).ConfigureAwait(false);
    }

    // BU-06: quien ve servicios pero no organizaciones recibe solo lo que puede asociar, sin más datos de la empresa (D-133).
    private static async Task<IResult> SearchAsync([AsParameters] RootCall c, [FromServices] IAuthorizationService authorization)
    {
        if (LinkQueryRules.FirstUnreadable(c.Http) is { } unreadable)
        {
            return unreadable;
        }

        var seesParties = (await authorization.AuthorizeAsync(c.Http.User, null, MdmPolicies.Read).ConfigureAwait(false)).Succeeded;
        var query = c.Http.Request.Query;
        var page = await c.Sender.Send(
            new SearchBusinessUnitAssignmentsQuery
            {
                PartyId = QueryValues.Id(query["partyId"]),
                BusinessUnitCode = QueryValues.Text(query["businessUnitCode"]),
                SystemCode = QueryValues.Text(query["systemCode"]),
                SystemInstanceCode = QueryValues.Text(query["systemInstanceCode"]),
                Status = QueryValues.Text(query["status"]),
                EffectiveOnly = QueryValues.Flag(query["effectiveOnly"]) ?? false,
                AsOf = QueryValues.Date(query["asOf"]),
                Limit = QueryValues.Number(query["limit"]),
                Cursor = QueryValues.Text(query["cursor"]),
                AssociableOnly = !seesParties,
            },
            c.Ct).ConfigureAwait(false);
        if (page.IsFailure)
        {
            return page.ToProblem(c.Http);
        }

        return seesParties
            ? TypedResults.Ok(new CursorResponse<BusinessUnitAssignmentDto>(page.Value.Items, page.Value.NextCursor, page.Value.HasMore))
            : TypedResults.Ok(new CursorResponse<AssociableCompanyDto>(
                [.. page.Value.Items.Select(AssociableCompanyDto.From)], page.Value.NextCursor, page.Value.HasMore));
    }

    /// <summary>La versión de la Party, las de los dos catálogos y el día; con «i», si ese día no es hoy y solo cuentan los intervalos.</summary>
    private static string TagOf(PartyBusinessUnitsDto found)
    {
        var (party, units, systems) = found.Sources;
        return string.Create(CultureInfo.InvariantCulture, $"p{party}.u{units}.s{systems}.d{found.AsOf:yyyyMMdd}{(found.IsToday ? string.Empty : "i")}");
    }

    private static PartyCall PartyOf(PartyPartCall c) => new(c.PartyId, c.Http, c.Sender);
}

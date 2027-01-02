using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Parties;
using Mdm.Application.Parties.Commands;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>
/// Socio de negocio (<c>Party</c>, API-MDM-002, D-074) bajo <c>/api/v1</c>. Usa los permisos de Organización: leer, crear, modificar,
/// ciclo de vida y aprobar, que es solo del responsable (D-140). Toda escritura menos el alta exige <c>If-Match</c> con la versión de la Party, también la de una parte suya.
/// </summary>
public static class PartyEndpoints
{
    internal const string Root = "/api/v1/parties";

    public static IEndpointRouteBuilder MapPartyEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var parties = app.MapGroup(Root).WithTags("Parties");
        parties.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.Read);
        parties.MapPost("/", RegisterAsync).RequireAuthorization(MdmPolicies.Create).RequireRateLimiting(HttpHardening.CreatePolicy);
        parties.MapGet("/{partyId:guid}", ([AsParameters] PartyCall c) => ReadAsync(c, party => party)).RequireAuthorization(MdmPolicies.Read);
        parties.MapPut("/{partyId:guid}", RenameAsync).RequireAuthorization(MdmPolicies.Update);
        parties.MapTransition("/{partyId:guid}/suspend", PartyTransition.Suspend);
        parties.MapTransition("/{partyId:guid}/activate", PartyTransition.Activate);
        parties.MapTransition("/{partyId:guid}", PartyTransition.Archive);
        parties.MapPartyPartEndpoints();
        parties.MapEstablishmentEndpoints();
        parties.MapFillingSiteEndpoints();
        parties.MapPartyBusinessUnitEndpoints();
        app.MapFillingSiteSearch();
        app.MapBusinessUnitAssignmentSearch();
        app.MapBusinessUnitEndpoints();
        app.MapPartyRelationshipEndpoints();
        app.MapExternalReferenceEndpoints();
        app.MapRelationshipKindEndpoints();
        app.MapPartyCatalogEndpoints();
        app.MapTenantCompanyEndpoints();
        return app;
    }

    /// <summary>200 o 304 de la Party o de una parte suya, con la versión de la Party como <c>ETag</c>.</summary>
    internal static async Task<IResult> ReadAsync<T>(PartyCall c, Func<PartyDto, T?> pick)
        where T : class
    {
        var party = await c.Sender.Send(new GetPartyQuery(c.PartyId), c.Ct).ConfigureAwait(false);
        if (party.IsFailure)
        {
            return party.ToProblem(c.Http);
        }

        var body = pick(party.Value);
        if (body is null)
        {
            return Problems.FromError(c.Http, PartyErrors.NotFound);
        }

        // La dirección de una ubicación, y el nombre y el estado de una unidad de negocio y de sus sistemas, cambian sin que cambie la versión
        // del socio: un 304 dejaría los anteriores en la caché del cliente.
        return party.Value.BusinessUnits.Count > 0 || party.Value.Establishments.Any(e => e.LocationId is not null)
            ? ETags.OkWithVersion(c.Http, party.Value.Version, body)
            : ETags.OkOrNotModified(c.Http, party.Value.Version, body);
    }

    /// <summary>Lee la precondición y manda la escritura: 204 con el nuevo <c>ETag</c>.</summary>
    internal static async Task<IResult> ChangeAsync(PartyCall c, Func<long, IRequest<Result<PartyWritten>>> command)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var written = await c.Sender.Send(command(precondition.Version), c.Ct).ConfigureAwait(false);
        return written.IsFailure ? written.ToProblem(c.Http) : Result<long>.Success(written.Value.Version).ToNoContent(c.Http);
    }

    /// <summary>Como <see cref="ChangeAsync"/>, para una escritura que crea una parte: 201 con su dirección.</summary>
    internal static async Task<IResult> AddAsync(PartyCall c, string collection, Func<long, IRequest<Result<PartyWritten>>> command)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var written = await c.Sender.Send(command(precondition.Version), c.Ct).ConfigureAwait(false);
        return written.ToCreated(c.Http, w => new CreatedResource($"{Root}/{c.PartyId}/{collection}/{w.Id}", w.Version, new CreatedResponse(w.Id, w.Version)));
    }

    // P-01
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var query = ListPartiesParameters.Read(c.Http.Request.Query);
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
            return TypedResults.Ok(new CursorResponse<PartySummaryDto>(page.Value.Items, page.Value.NextCursor, page.Value.HasMore));
        }

        // ADR-0261 D6: la paginación por desplazamiento está en retirada.
        c.Http.Response.Headers["Deprecation"] = "true";
        var size = query.Value.PageSize ?? ListPartiesQuery.DefaultPageSize;
        return TypedResults.Ok(new PagedResponse<PartySummaryDto>(
            page.Value.Items, query.Value.Page ?? 1, size, total, (int)Math.Ceiling(total / (double)size)));
    }

    // P-02
    private static async Task<IResult> RegisterAsync([AsParameters] RootCall c, [FromBody] RegisterPartyRequest? body)
    {
        body ??= new RegisterPartyRequest(null, null, null);
        if (body.Location is not null)
        {
            return Problems.FromError(c.Http, PartyErrors.LocationNotSupported);
        }

        var created = await c.Sender.Send(
            new RegisterPartyCommand(body.Type, body.Code, body.LegalName, body.PrimaryIdentifier) { TradeName = body.TradeName, Roles = body.Roles ?? [] },
            c.Ct).ConfigureAwait(false);
        return created.ToCreated(c.Http, p => new CreatedResource($"{Root}/{p.Id}", p.Version, new PartyCreatedResponse(p.Id, p.Version, null)));
    }

    // P-04
    private static async Task<IResult> RenameAsync([AsParameters] PartyCall c, [FromBody] RenamePartyRequest? body) =>
        body?.Location is not null
            ? Problems.FromError(c.Http, PartyErrors.LocationNotSupported)
            : await ChangeAsync(c, version => new RenamePartyCommand(c.PartyId, version, body?.LegalName, body?.TradeName)).ConfigureAwait(false);

    // P-05 a P-07: del responsable (D-140).
    private static void MapTransition(this RouteGroupBuilder parties, string route, PartyTransition transition) =>
        parties.MapMethods(route, [transition == PartyTransition.Archive ? HttpMethods.Delete : HttpMethods.Post], ([AsParameters] PartyCall c, [FromBody] ActionRequest? body) =>
                ChangeAsync(c, version => new ChangePartyStatusCommand(c.PartyId, version, transition) { Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.PartyApprove);
}

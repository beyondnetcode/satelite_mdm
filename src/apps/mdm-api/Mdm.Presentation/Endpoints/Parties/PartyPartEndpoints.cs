using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Common;
using Mdm.Application.Parties;
using Mdm.Application.Parties.Commands;
using Mdm.Application.Parties.DTOs;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Partes de la Party: identificadores (P-08 a P-10), roles (P-11 a P-15), clasificaciones (P-30, P-31) y sedes (P-16 a P-22).</summary>
internal static class PartyPartEndpoints
{
    private const string PartyRoute = "/{partyId:guid}";

    public static void MapPartyPartEndpoints(this RouteGroupBuilder parties)
    {
        const string Identifiers = PartyRoute + "/identifiers";
        parties.MapGet(Identifiers, ([AsParameters] PartyCall c) => PartyEndpoints.ReadAsync(c, p => new ItemsResponse<PartyIdentifierDto>(p.Identifiers)))
            .RequireAuthorization(MdmPolicies.Read);
        parties.MapPost(Identifiers, AddIdentifierAsync).RequireAuthorization(MdmPolicies.Update);
        parties.MapEnd(Identifiers + "/{partId:guid}/expire", DatedPart.Identifier);

        const string Roles = PartyRoute + "/roles";
        parties.MapGet(Roles, ([AsParameters] PartyCall c) => PartyEndpoints.ReadAsync(c, p => new ItemsResponse<PartyRoleDto>(p.Roles)))
            .RequireAuthorization(MdmPolicies.Read);
        parties.MapPost(Roles, ([AsParameters] PartyCall c, [FromBody] RoleInput? body) =>
                PartyEndpoints.AddAsync(c, "roles", version => new AssignPartyRoleCommand(c.PartyId, version, body ?? new RoleInput(null))))
            .RequireAuthorization(MdmPolicies.Update);
        parties.MapRoleSwitch(Roles + "/{partId:guid}/suspend", active: false);
        parties.MapRoleSwitch(Roles + "/{partId:guid}/activate", active: true);
        parties.MapEnd(Roles + "/{partId:guid}/terminate", DatedPart.Role);

        const string Classifications = PartyRoute + "/classifications";
        parties.MapPost(Classifications, ClassifyAsync).RequireAuthorization(MdmPolicies.Update);
        parties.MapEnd(Classifications + "/{partId:guid}/end", DatedPart.Classification);
    }

    public static void MapEstablishmentEndpoints(this RouteGroupBuilder parties)
    {
        const string Establishments = PartyRoute + "/establishments";
        const string Establishment = Establishments + "/{partId:guid}";
        parties.MapGet(Establishments, ListEstablishmentsAsync).RequireAuthorization(MdmPolicies.Read);
        parties.MapPost(Establishments, ([AsParameters] PartyCall c, [FromBody] EstablishmentRequest? body) =>
                PartyEndpoints.AddAsync(c, "establishments", version => new OpenEstablishmentCommand(c.PartyId, version, body?.Code, InputOf(body))))
            .RequireAuthorization(MdmPolicies.Update);
        parties.MapGet(Establishment, ([AsParameters] PartyPartCall c) =>
                PartyEndpoints.ReadAsync(PartyOf(c), p => p.Establishments.FirstOrDefault(e => e.Id == c.PartId)))
            .RequireAuthorization(MdmPolicies.Read);
        parties.MapPut(Establishment, ([AsParameters] PartyPartCall c, [FromBody] EstablishmentRequest? body) =>
                PartyEndpoints.ChangeAsync(PartyOf(c), version => new ChangeEstablishmentCommand(c.PartyId, version, c.PartId, InputOf(body))))
            .RequireAuthorization(MdmPolicies.Update);
        parties.MapEstablishmentTransition(Establishment + "/deactivate", EstablishmentTransition.Deactivate);
        parties.MapEstablishmentTransition(Establishment + "/reactivate", EstablishmentTransition.Reactivate);
        parties.MapEstablishmentTransition(Establishment, EstablishmentTransition.Close);
    }

    // P-09
    private static Task<IResult> AddIdentifierAsync([AsParameters] PartyCall c, [FromBody] AddIdentifierRequest? body) =>
        PartyEndpoints.AddAsync(c, "identifiers", version => new AddPartyIdentifierCommand(
            c.PartyId, version, new IdentifierInput(body?.CountryCode, body?.SchemeCode, body?.Value, body?.ValidFrom))
        {
            IsPrimary = body?.IsPrimary ?? false,
            ReplacesPrimary = body?.ReplacesPrimary ?? false,
        });

    // P-30
    private static Task<IResult> ClassifyAsync([AsParameters] PartyCall c, [FromBody] ClassifyPartyRequest? body) =>
        PartyEndpoints.AddAsync(c, "classifications", version => new ClassifyPartyCommand(c.PartyId, version, body?.SchemeCode, body?.Value)
        {
            ValidFrom = body?.ValidFrom,
            ReplacesCurrent = body?.ReplacesCurrent ?? false,
        });

    // P-16: sin status, todas, también las cerradas.
    private static Task<IResult> ListEstablishmentsAsync([AsParameters] PartyCall c)
    {
        Func<EstablishmentDto, bool>? wanted = c.Http.Request.Query["status"].ToString() switch
        {
            "" => _ => true,
            "active" => e => e.IsActive,
            "inactive" => e => e is { IsActive: false, IsClosed: false },
            "closed" => e => e.IsClosed,
            _ => null,
        };
        return wanted is null
            ? Task.FromResult(Problems.FromError(c.Http, ApplicationErrors.Validation.StatusInvalid))
            : PartyEndpoints.ReadAsync(c, p => new ItemsResponse<EstablishmentDto>([.. p.Establishments.Where(wanted)]));
    }

    // P-10 y P-15 son del responsable (D-140); terminar una clasificación (P-31) es modificar el socio.
    private static void MapEnd(this RouteGroupBuilder parties, string route, DatedPart part) =>
        parties.MapPost(route, ([AsParameters] PartyPartCall c, [FromBody] EndValidityRequest? body) =>
                PartyEndpoints.ChangeAsync(PartyOf(c), version => new EndPartyPartCommand(c.PartyId, version, part, c.PartId)
                {
                    ValidTo = body?.ValidTo,
                    Reason = body?.Reason,
                }))
            .RequireAuthorization(part == DatedPart.Classification ? MdmPolicies.Update : MdmPolicies.PartyApprove);

    private static void MapRoleSwitch(this RouteGroupBuilder parties, string route, bool active) =>
        parties.MapPost(route, ([AsParameters] PartyPartCall c, [FromBody] ActionRequest? body) =>
                PartyEndpoints.ChangeAsync(PartyOf(c), version => new SetPartyRoleActiveCommand(c.PartyId, version, c.PartId, active) { Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.Update);

    // P-22 es del responsable (D-140); desactivar y reactivar (P-20, P-21), de quien gestiona.
    private static void MapEstablishmentTransition(this RouteGroupBuilder parties, string route, EstablishmentTransition transition) =>
        parties.MapMethods(route, [transition == EstablishmentTransition.Close ? HttpMethods.Delete : HttpMethods.Post], ([AsParameters] PartyPartCall c, [FromBody] ActionRequest? body) =>
                PartyEndpoints.ChangeAsync(PartyOf(c), version =>
                    new ChangeEstablishmentStatusCommand(c.PartyId, version, c.PartId, transition) { Reason = body?.Reason }))
            .RequireAuthorization(transition == EstablishmentTransition.Close ? MdmPolicies.PartyApprove : MdmPolicies.Lifecycle);

    private static EstablishmentInput InputOf(EstablishmentRequest? body) => body?.ToInput() ?? new EstablishmentInput(null, null, null);

    private static PartyCall PartyOf(PartyPartCall c) => new(c.PartyId, c.Http, c.Sender);
}

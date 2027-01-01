using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Catálogos de Party, de solo lectura y comunes a todos los tenants. Su <c>ETag</c> se deriva del contenido.</summary>
internal static class PartyCatalogEndpoints
{
    public static void MapPartyCatalogEndpoints(this IEndpointRouteBuilder app)
    {
        var catalogs = app.MapGroup("/api/v1/catalogs").WithTags("PartyCatalogs").RequireAuthorization(MdmPolicies.Read);
        catalogs.MapGet("/identifier-schemes", ([AsParameters] RootCall c) =>
            ListAsync(c, f => new ListIdentifierSchemesQuery(f.CountryCode, f.PartyType, f.IncludeInactive)));
        catalogs.MapGet("/party-role-types", ([AsParameters] RootCall c) => ListAsync(c, f => new ListPartyRoleTypesQuery(f.PartyType, f.IncludeInactive)));
        catalogs.MapGet("/party-classification-schemes", ([AsParameters] RootCall c) => ListAsync(c, _ => new ListClassificationSchemesQuery()));
        catalogs.MapGet("/relationship-kinds", ([AsParameters] RootCall c) => ListAsync(c, f => new ListRelationshipKindsQuery(f.IncludeInactive)));
        catalogs.MapGet("/establishment-kinds", ([AsParameters] RootCall c) => ListAsync(c, f => new ListEstablishmentKindsQuery(f.IncludeInactive)));
        catalogs.MapGet("/filling-site-kinds", ([AsParameters] RootCall c) => ListAsync(c, f => new ListFillingSiteKindsQuery(f.IncludeInactive)));
    }

    private sealed record Filters(string? CountryCode, string? PartyType, bool IncludeInactive);

    private static async Task<IResult> ListAsync<T>(RootCall c, Func<Filters, MediatR.IRequest<Result<IReadOnlyList<T>>>> query)
    {
        var filters = Read(c.Http.Request.Query);
        if (filters.IsFailure)
        {
            return filters.ToProblem(c.Http);
        }

        var list = await c.Sender.Send(query(filters.Value), c.Ct).ConfigureAwait(false);
        return list.IsFailure ? list.ToProblem(c.Http) : ETags.OkOrNotModifiedByContent(c.Http, new ItemsResponse<T>(list.Value));
    }

    private static Result<Filters> Read(IQueryCollection query)
    {
        string? inactive = query["includeInactive"];
        var includeInactive = false;
        if (!string.IsNullOrWhiteSpace(inactive) && !bool.TryParse(inactive, out includeInactive))
        {
            return Result<Filters>.Failure(ApplicationErrors.Validation.IncludeInactiveInvalid);
        }

        var partyType = Text(query["partyType"]);
        return partyType is null || partyType == PartyType.ORGANIZATION.Name || partyType == PartyType.PERSON.Name
            ? Result<Filters>.Success(new Filters(Text(query["countryCode"]), partyType, includeInactive))
            : Result<Filters>.Failure(PartyErrors.Validation.TypeInvalid);
    }

    private static string? Text(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;
}

using Mdm.Application.Reference.Queries;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Reference;

/// <summary>
/// Listas de los códigos tributarios por país y de los perfiles de datos adicionales (SC-03 a SC-05 de API-MDM-004, D-111). Son de la plataforma.
/// La ficha y el mantenimiento de los códigos están en <see cref="TaxCatalogMaintenanceEndpoints"/>; los perfiles no se mantienen.
/// </summary>
internal static class TaxCatalogEndpoints
{
    public static void MapTaxCatalogs(this IEndpointRouteBuilder app)
    {
        var catalogs = app.MapGroup("/api/v1/catalogs").WithTags("ServiceCatalogs").RequireAuthorization(MdmPolicies.ServicesRead);
        catalogs.MapGet("/tax-affectation-types", ([AsParameters] RootCall c) =>
            ListAsync(c, inactive => new ListTaxAffectationTypesQuery(CountryOf(c), inactive)));
        catalogs.MapGet("/detraction-codes", ([AsParameters] RootCall c) =>
            ListAsync(c, inactive => new ListDetractionCodesQuery(CountryOf(c), inactive)));
        catalogs.MapGet("/additional-data-profiles", ([AsParameters] RootCall c) =>
            ListAsync(c, inactive => new ListAdditionalDataProfilesQuery(inactive)));
    }

    private static string? CountryOf(RootCall c) => QueryValues.Text(c.Http.Request.Query["countryCode"]);

    private static async Task<IResult> ListAsync<T>(RootCall c, Func<bool, MediatR.IRequest<Result<IReadOnlyList<T>>>> query)
    {
        var includeInactive = ReferenceEndpoints.ReadIncludeInactive(c.Http.Request.Query);
        return includeInactive.IsFailure
            ? includeInactive.ToProblem(c.Http)
            : ReferenceEndpoints.ToList(await c.Sender.Send(query(includeInactive.Value), c.Ct).ConfigureAwait(false), c.Http, item => item);
    }
}

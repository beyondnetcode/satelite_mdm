using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Common;
using Mdm.Application.Reference.Commands;
using Mdm.Application.Reference.Queries;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Endpoints.Organization;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Reference;

/// <summary>Parámetros comunes de un endpoint de país.</summary>
public readonly record struct CountryCall(string CountryCode, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>
/// Datos de referencia multipaís bajo <c>/api/v1</c> (D-068): CO-01, CO-03, CO-07 y CU-01 de API-MDM-003 y SC-02 de
/// API-MDM-004. Son de la plataforma (D-069): los lee cualquier tenant con su scope y solo los cambia el tenant interno.
/// </summary>
public static class ReferenceEndpoints
{
    private const string CountriesPath = "/api/v1/geo/countries";

    public static IEndpointRouteBuilder MapReferenceEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var api = app.MapGroup("/api/v1");

        // Un código que no son dos letras mayúsculas no es una ruta de país: 404.
        const string Country = "/{countryCode:regex(^[A-Z]{{2}}$)}";
        var countries = api.MapGroup("/geo/countries").WithTags("Countries");
        countries.MapGet("/", ListCountriesAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        countries.MapGet(Country, GetCountryAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        countries.MapPut(Country + "/region", PutRegionAsync).RequireAuthorization(MdmPolicies.GeographyApprove);

        var catalogs = api.MapGroup("/catalogs");
        catalogs.MapGet("/currencies", ListCurrenciesAsync).WithTags("Countries").RequireAuthorization(MdmPolicies.GeographyRead);
        catalogs.MapGet("/units-of-measure", ListUnitsAsync).WithTags("ServiceCatalogs").RequireAuthorization(MdmPolicies.ServicesRead);
        return app;
    }

    // CO-01
    private static async Task<IResult> ListCountriesAsync([AsParameters] RootCall c)
    {
        string? status = c.Http.Request.Query["status"];
        string? search = c.Http.Request.Query["search"];
        var query = new ListCountriesQuery(string.IsNullOrWhiteSpace(status) ? null : status, search);
        var countries = await c.Sender.Send(query, c.Ct).ConfigureAwait(false);
        return ToList(countries, c.Http, CountrySummaryResponse.From);
    }

    // CO-03. Siempre 200: la ficha trae la configuración regional, que tiene su propia versión, así que el ETag del país no
    // dice si la ficha entera cambió y un 304 podría ocultar un cambio.
    private static async Task<IResult> GetCountryAsync([AsParameters] CountryCall c)
    {
        var country = await c.Sender.Send(new GetCountryQuery(c.CountryCode), c.Ct).ConfigureAwait(false);
        if (country.IsFailure)
        {
            return country.ToProblem(c.Http);
        }

        ETags.Set(c.Http, country.Value.Summary.Version);
        return TypedResults.Ok(CountryResponse.From(country.Value));
    }

    // CO-07
    private static async Task<IResult> PutRegionAsync([AsParameters] CountryCall c, [FromBody] CountryRegionRequest? body)
    {
        var precondition = ETags.ReadDeclareOrMatch(c.Http);
        if (precondition?.Failure is { } failure)
        {
            return failure;
        }

        var command = new SaveCountryRegionCommand(c.CountryCode, precondition?.Version, (body ?? new CountryRegionRequest()).ToInput());
        var saved = await c.Sender.Send(command, c.Ct).ConfigureAwait(false);
        if (saved is { IsSuccess: true, Value.Declared: false })
        {
            return Result<long>.Success(saved.Value.Version).ToNoContent(c.Http);
        }

        return saved.ToCreated(c.Http, r => new CreatedResource(
            $"{CountriesPath}/{c.CountryCode}", r.Version, new CreatedResponse(r.CountryId, r.Version)));
    }

    // CU-01
    private static async Task<IResult> ListCurrenciesAsync([AsParameters] RootCall c)
    {
        var includeInactive = ReadIncludeInactive(c.Http.Request.Query);
        return includeInactive.IsFailure
            ? includeInactive.ToProblem(c.Http)
            : ToList(await c.Sender.Send(new ListCurrenciesQuery(includeInactive.Value), c.Ct).ConfigureAwait(false), c.Http, CurrencyResponse.From);
    }

    // SC-02
    private static async Task<IResult> ListUnitsAsync([AsParameters] RootCall c)
    {
        var includeInactive = ReadIncludeInactive(c.Http.Request.Query);
        return includeInactive.IsFailure
            ? includeInactive.ToProblem(c.Http)
            : ToList(await c.Sender.Send(new ListUnitsOfMeasureQuery(includeInactive.Value), c.Ct).ConfigureAwait(false), c.Http, UnitOfMeasureResponse.From);
    }

    private static IResult ToList<TDto, TResponse>(Result<IReadOnlyList<TDto>> result, HttpContext http, Func<TDto, TResponse> map) =>
        result.IsFailure
            ? result.ToProblem(http)
            : ETags.OkOrNotModifiedByContent(http, new ListResponse<TResponse>([.. result.Value.Select(map)]));

    private static Result<bool> ReadIncludeInactive(IQueryCollection query)
    {
        string? raw = query["includeInactive"];
        if (string.IsNullOrWhiteSpace(raw))
        {
            return Result<bool>.Success(false);
        }

        return bool.TryParse(raw, out var value)
            ? Result<bool>.Success(value)
            : Result<bool>.Failure(ApplicationErrors.Validation.IncludeInactiveInvalid);
    }
}

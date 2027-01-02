using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Common;
using Mdm.Application.Geography.Places;
using Mdm.Application.Reference.Commands;
using Mdm.Application.Reference.Queries;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Reference;

/// <summary>Parámetros comunes de un endpoint de país.</summary>
public readonly record struct CountryCall(string CountryCode, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>
/// Datos de referencia multipaís bajo <c>/api/v1</c> (D-068): CO-01 a CO-03 de API-MDM-003 (países, como lugares), RS-01 a
/// RS-04 de API-MDM-006 (configuración regional y monedas, D-070; las monedas se escriben en <see cref="CurrencyEndpoints"/>) y SC-02 de API-MDM-004 (las demás de unidades, en <see cref="UnitOfMeasureEndpoints"/>; las de categorías, en <see cref="ServiceCategoryEndpoints"/>; las de códigos tributarios y perfiles, en <see cref="TaxCatalogEndpoints"/>). Son de la plataforma (D-069): los lee cualquier tenant con su scope y solo los cambia el tenant interno.
/// </summary>
public static class ReferenceEndpoints
{
    private const string SettingsPath = "/api/v1/catalogs/regional-settings";

    public static IEndpointRouteBuilder MapReferenceEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var api = app.MapGroup("/api/v1");

        // Un código que no son dos letras mayúsculas no es una ruta de país: 404.
        const string Country = "/{countryCode:regex(^[A-Z]{{2}}$)}";
        var countries = api.MapGroup("/geo/countries").WithTags("Countries");
        countries.MapGet("/", ListCountriesAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        countries.MapPost("/", RegisterCountryAsync).RequireAuthorization(MdmPolicies.GeographyApprove);
        countries.MapGet(Country, GetCountryAsync).RequireAuthorization(MdmPolicies.GeographyRead);

        var catalogs = api.MapGroup("/catalogs");
        var settings = catalogs.MapGroup("/regional-settings").WithTags("RegionalSettings");
        settings.MapGet("/", ListSettingsAsync).RequireAuthorization(MdmPolicies.RegionalRead);
        settings.MapGet(Country, GetSettingsAsync).RequireAuthorization(MdmPolicies.RegionalRead);
        settings.MapPut(Country, PutSettingsAsync).RequireAuthorization(MdmPolicies.RegionalApprove);
        catalogs.MapGet("/currencies", ListCurrenciesAsync).WithTags("RegionalSettings").RequireAuthorization(MdmPolicies.RegionalRead);
        catalogs.MapGet("/units-of-measure", ListUnitsAsync).WithTags("ServiceCatalogs").RequireAuthorization(MdmPolicies.ServicesRead);
        app.MapCurrencyWrites();
        app.MapUnitOfMeasure();
        app.MapServiceCategory();
        app.MapTaxCatalogs();
        app.MapTaxCatalogMaintenance();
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

    // CO-02
    private static async Task<IResult> RegisterCountryAsync([AsParameters] RootCall c, [FromBody] RegisterCountryCommand? body)
    {
        var registered = await c.Sender.Send(body ?? new RegisterCountryCommand(null, null, null), c.Ct).ConfigureAwait(false);
        return registered.ToCreated(c.Http, w => new CreatedResource($"/api/v1/geo/countries/{body!.Alpha2}", w.Version, new CreatedResponse(w.Id, w.Version)));
    }

    // CO-03
    private static async Task<IResult> GetCountryAsync([AsParameters] CountryCall c)
    {
        var country = await c.Sender.Send(new GetCountryQuery(c.CountryCode), c.Ct).ConfigureAwait(false);
        if (country.IsFailure)
        {
            return country.ToProblem(c.Http);
        }

        return ETags.OkOrNotModified(c.Http, country.Value.Summary.Version, CountryResponse.From(country.Value));
    }

    // RS-01
    private static async Task<IResult> ListSettingsAsync([AsParameters] RootCall c) =>
        ToList(await c.Sender.Send(new ListCountrySettingsQuery(), c.Ct).ConfigureAwait(false), c.Http, CountrySettingsResponse.From);

    // RS-02
    private static async Task<IResult> GetSettingsAsync([AsParameters] CountryCall c)
    {
        var settings = await c.Sender.Send(new GetCountrySettingsQuery(c.CountryCode), c.Ct).ConfigureAwait(false);
        return settings.IsFailure
            ? settings.ToProblem(c.Http)
            : ETags.OkOrNotModified(c.Http, settings.Value.Version, CountrySettingsResponse.From(settings.Value));
    }

    // RS-03
    private static async Task<IResult> PutSettingsAsync([AsParameters] CountryCall c, [FromBody] CountrySettingsRequest? body)
    {
        var precondition = ETags.ReadDeclareOrMatch(c.Http);
        if (precondition?.Failure is { } failure)
        {
            return failure;
        }

        var command = new SaveCountrySettingsCommand(c.CountryCode, precondition?.Version, (body ?? new CountrySettingsRequest()).ToInput());
        var saved = await c.Sender.Send(command, c.Ct).ConfigureAwait(false);
        if (saved is { IsSuccess: true, Value.Declared: false })
        {
            return Result<long>.Success(saved.Value.Version).ToNoContent(c.Http);
        }

        return saved.ToCreated(c.Http, r => new CreatedResource(
            $"{SettingsPath}/{c.CountryCode}", r.Version, new DeclaredSettingsResponse(r.CountryCode, r.Version)));
    }

    // RS-04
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

    internal static IResult ToList<TDto, TResponse>(Result<IReadOnlyList<TDto>> result, HttpContext http, Func<TDto, TResponse> map) =>
        result.IsFailure
            ? result.ToProblem(http)
            : ETags.OkOrNotModifiedByContent(http, new ListResponse<TResponse>([.. result.Value.Select(map)]));

    internal static Result<bool> ReadIncludeInactive(IQueryCollection query)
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

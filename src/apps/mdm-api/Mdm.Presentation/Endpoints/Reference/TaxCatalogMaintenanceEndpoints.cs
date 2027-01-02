using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Reference;
using Mdm.Application.Reference.Commands;
using Mdm.Application.Reference.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.TaxCatalogs;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Reference;

/// <summary>Parámetros comunes de un endpoint de un código tributario, que se nombra por su país y su código exactos.</summary>
public readonly record struct TaxCatalogCall(string CountryCode, string Code, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>
/// SC-16, SC-18, SC-21 y SC-23. País y código oficial solo en el alta; los tramos, solo en la detracción. El código, al cambiar, sobra; si
/// llega, tiene que ser el de la ruta.
/// </summary>
public sealed record TaxCatalogRequest(string? Code, string? Name)
{
    public string? CountryCode { get; init; }

    public string? OfficialCode { get; init; }

    public bool? Active { get; init; }

    public IReadOnlyList<DetractionRateInput?>? Rates { get; init; }
}

/// <summary>Resultado del alta: el código ya normalizado, en su país.</summary>
public sealed record TaxCatalogCreatedResponse(string CountryCode, string Code, long Version);

/// <summary>
/// Ficha y mantenimiento de los tipos de afectación y de los códigos de detracción (SC-16 a SC-27 de API-MDM-004, D-119, D-135). Son un dato de la
/// plataforma: los lee cualquiera y solo los cambia el tenant interno. Toda escritura menos el alta exige <c>If-Match</c>.
/// </summary>
internal static class TaxCatalogMaintenanceEndpoints
{
    // Un país o un código sin la forma de los guardados no es una ruta de estos catálogos: 404.
    private const string One = "/{countryCode:regex(^[A-Z]{{2}}$)}/{code:regex(^[A-Z]{{2}}-[A-Z0-9][A-Z0-9-]{{0,46}}$)}";

    public static void MapTaxCatalogMaintenance(this IEndpointRouteBuilder app)
    {
        var affectations = app.MapCatalog(TaxCatalogKind.TaxAffectationType, "/api/v1/catalogs/tax-affectation-types");
        affectations.MapGet(One, GetAffectationAsync).RequireAuthorization(MdmPolicies.ServicesRead);
        var detractions = app.MapCatalog(TaxCatalogKind.DetractionCode, "/api/v1/catalogs/detraction-codes");
        detractions.MapGet(One, GetDetractionAsync).RequireAuthorization(MdmPolicies.ServicesRead);
    }

    private static RouteGroupBuilder MapCatalog(this IEndpointRouteBuilder app, TaxCatalogKind kind, string root)
    {
        var catalog = app.MapGroup(root).WithTags("ServiceCatalogs");
        catalog.MapPost("/", ([AsParameters] RootCall c, [FromBody] TaxCatalogRequest? body) => RegisterAsync(c, (kind, root), body))
            .RequireAuthorization(MdmPolicies.TaxCatalogAdmin);
        catalog.MapPut(One, ([AsParameters] TaxCatalogCall c, [FromBody] TaxCatalogRequest? body) => WriteAsync(
            c,
            NotEditable(kind, body),
            version => new ChangeTaxCatalogEntryCommand(KeyOf(kind, c), version, body?.Name) { BodyCode = body?.Code, Active = body?.Active, Rates = body?.Rates }))
            .RequireAuthorization(MdmPolicies.TaxCatalogAdmin);
        catalog.MapSwitch(One + "/activate", kind, active: true);
        catalog.MapSwitch(One + "/deactivate", kind, active: false);
        // SC-26 y SC-27
        catalog.MapPost(One + "/verify", ([AsParameters] TaxCatalogCall c) =>
            WriteAsync(c, null, version => new VerifyTaxCatalogEntryCommand(KeyOf(kind, c), version)))
            .RequireAuthorization(MdmPolicies.TaxCatalogAdmin);
        return catalog;
    }

    // SC-17
    private static async Task<IResult> GetAffectationAsync([AsParameters] TaxCatalogCall c)
    {
        var type = await c.Sender.Send(new GetTaxAffectationTypeQuery(c.CountryCode, c.Code), c.Ct).ConfigureAwait(false);
        return type.IsFailure ? type.ToProblem(c.Http) : ETags.OkOrNotModified(c.Http, type.Value.Version, type.Value);
    }

    // SC-22. Su ETag es la versión del registro, como pide el contrato, aunque la tasa de hoy cambie de un día a otro.
    private static async Task<IResult> GetDetractionAsync([AsParameters] TaxCatalogCall c)
    {
        var code = await c.Sender.Send(new GetDetractionCodeQuery(c.CountryCode, c.Code), c.Ct).ConfigureAwait(false);
        return code.IsFailure ? code.ToProblem(c.Http) : ETags.OkOrNotModified(c.Http, code.Value.Version, code.Value);
    }

    // SC-16 y SC-21
    private static async Task<IResult> RegisterAsync(RootCall c, (TaxCatalogKind Kind, string Root) catalog, TaxCatalogRequest? body)
    {
        if (ForeignRates(catalog.Kind, body) is { } foreign)
        {
            return NotAllowed(c.Http, foreign);
        }

        var command = new RegisterTaxCatalogEntryCommand(catalog.Kind, body?.CountryCode, body?.Code)
        {
            OfficialCode = body?.OfficialCode,
            Name = body?.Name,
            Active = body?.Active,
            Rates = body?.Rates,
        };
        var created = await c.Sender.Send(command, c.Ct).ConfigureAwait(false);
        return created.ToCreated(c.Http, w => new CreatedResource(
            $"{catalog.Root}/{w.CountryCode}/{w.Code}", w.Version, new TaxCatalogCreatedResponse(w.CountryCode, w.Code, w.Version)));
    }

    // SC-19, SC-20, SC-24 y SC-25
#pragma warning disable S107 // Dónde, qué ruta, de qué catálogo y a qué estado.
    private static void MapSwitch(this RouteGroupBuilder catalog, string route, TaxCatalogKind kind, bool active) =>
#pragma warning restore S107
        catalog.MapPost(route, ([AsParameters] TaxCatalogCall c) =>
            WriteAsync(c, null, version => new SetTaxCatalogEntryActiveCommand(KeyOf(kind, c), version, active)))
            .RequireAuthorization(MdmPolicies.TaxCatalogAdmin);

    /// <summary>La precondición (428), lo que no se admite (400) y la escritura: 204 con el nuevo <c>ETag</c>.</summary>
    private static async Task<IResult> WriteAsync(TaxCatalogCall c, string? notAllowed, Func<long, IRequest<Result<TaxCatalogWritten>>> command)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        if (notAllowed is not null)
        {
            return NotAllowed(c.Http, notAllowed);
        }

        var written = await c.Sender.Send(command(precondition.Version), c.Ct).ConfigureAwait(false);
        return written.IsFailure ? written.ToProblem(c.Http) : Result<long>.Success(written.Value.Version).ToNoContent(c.Http);
    }

    private static TaxCatalogKey KeyOf(TaxCatalogKind kind, TaxCatalogCall c) => new(kind, c.CountryCode, c.Code);

    private static string? NotEditable(TaxCatalogKind kind, TaxCatalogRequest? body)
    {
        if (body?.CountryCode is not null)
        {
            return "countryCode";
        }

        return body?.OfficialCode is not null ? "officialCode" : ForeignRates(kind, body);
    }

    private static string? ForeignRates(TaxCatalogKind kind, TaxCatalogRequest? body) =>
        kind == TaxCatalogKind.TaxAffectationType && body?.Rates is not null ? "rates" : null;

    private static IResult NotAllowed(HttpContext http, string field) => LinkQueryRules.FieldProblem(http, TaxCatalogErrors.Validation.FieldNotAllowed, field);
}

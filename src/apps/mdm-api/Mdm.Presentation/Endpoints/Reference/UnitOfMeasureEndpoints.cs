using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Reference;
using Mdm.Application.Reference.Commands;
using Mdm.Application.Reference.Queries;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Reference;

/// <summary>Parámetros comunes de un endpoint de una unidad, que se nombra por su código exacto.</summary>
public readonly record struct UnitOfMeasureCall(string Code, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>SC-12 y SC-13. Al cambiar, el código sobra; si llega, tiene que ser el de la ruta.</summary>
public sealed record UnitOfMeasureRequest(string? Code, string? Name)
{
    public string? UnEce20Code { get; init; }

    public IReadOnlyList<UnitTaxCodeInput?>? TaxCodes { get; init; }

    public string? Dimension { get; init; }

    public string? MeasurementSystem { get; init; }

    public UnitConversionInput? Conversion { get; init; }

    public bool? Active { get; init; }

    internal static UnitOfMeasureInput InputOf(UnitOfMeasureRequest? body) => new(body?.Name)
    {
        UnEce20Code = body?.UnEce20Code,
        TaxCodes = body?.TaxCodes,
        Dimension = body?.Dimension,
        MeasurementSystem = body?.MeasurementSystem,
        Conversion = body?.Conversion,
    };
}

/// <summary>Resultado del alta: la unidad se identifica por su código ya normalizado.</summary>
public sealed record UnitOfMeasureCreatedResponse(string Code, long Version);

/// <summary>
/// Ficha y mantenimiento de las unidades de medida (SC-11 a SC-15 de API-MDM-004, D-109). Son un dato de la plataforma: las lee cualquiera
/// y solo las cambia el tenant interno. Toda escritura menos el alta exige <c>If-Match</c>.
/// </summary>
internal static class UnitOfMeasureEndpoints
{
    private const string Root = "/api/v1/catalogs/units-of-measure";

    // Un código sin la forma de los guardados no es una ruta de unidad: 404.
    private const string One = "/{code:regex(^[A-Z][A-Z0-9_]{{1,49}}$)}";

    public static void MapUnitOfMeasure(this IEndpointRouteBuilder app)
    {
        var units = app.MapGroup(Root).WithTags("ServiceCatalogs");
        units.MapGet(One, GetAsync).RequireAuthorization(MdmPolicies.ServicesRead);
        units.MapPost("/", RegisterAsync).RequireAuthorization(MdmPolicies.ServiceCatalogAdmin);
        units.MapPut(One, ([AsParameters] UnitOfMeasureCall c, [FromBody] UnitOfMeasureRequest? body) =>
            ChangeAsync(c, version => new ChangeUnitOfMeasureCommand(c.Code, version, UnitOfMeasureRequest.InputOf(body)) { BodyCode = body?.Code, Active = body?.Active }))
            .RequireAuthorization(MdmPolicies.ServiceCatalogAdmin);
        units.MapSwitch(One + "/deactivate", active: false);
        units.MapSwitch(One + "/activate", active: true);
    }

    // SC-11
    private static async Task<IResult> GetAsync([AsParameters] UnitOfMeasureCall c)
    {
        var unit = await c.Sender.Send(new GetUnitOfMeasureQuery(c.Code), c.Ct).ConfigureAwait(false);
        return unit.IsFailure ? unit.ToProblem(c.Http) : ETags.OkOrNotModified(c.Http, unit.Value.Version, UnitOfMeasureResponse.From(unit.Value));
    }

    // SC-12
    private static async Task<IResult> RegisterAsync([AsParameters] RootCall c, [FromBody] UnitOfMeasureRequest? body)
    {
        var command = new RegisterUnitOfMeasureCommand(body?.Code, UnitOfMeasureRequest.InputOf(body)) { Active = body?.Active };
        var created = await c.Sender.Send(command, c.Ct).ConfigureAwait(false);
        return created.ToCreated(c.Http, w => new CreatedResource($"{Root}/{w.Code}", w.Version, new UnitOfMeasureCreatedResponse(w.Code, w.Version)));
    }

    // SC-14 y SC-15
    private static void MapSwitch(this RouteGroupBuilder units, string route, bool active) =>
        units.MapPost(route, ([AsParameters] UnitOfMeasureCall c) => ChangeAsync(c, version => new SetUnitOfMeasureActiveCommand(c.Code, version, active)))
            .RequireAuthorization(MdmPolicies.ServiceCatalogAdmin);

    /// <summary>Lee la precondición y manda la escritura: 204 con el nuevo <c>ETag</c>.</summary>
    private static async Task<IResult> ChangeAsync(UnitOfMeasureCall c, Func<long, IRequest<Result<UnitOfMeasureWritten>>> command)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var written = await c.Sender.Send(command(precondition.Version), c.Ct).ConfigureAwait(false);
        return written.IsFailure ? written.ToProblem(c.Http) : Result<long>.Success(written.Value.Version).ToNoContent(c.Http);
    }
}

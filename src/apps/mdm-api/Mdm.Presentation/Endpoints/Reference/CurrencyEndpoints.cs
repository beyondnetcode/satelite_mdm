using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Reference;
using Mdm.Application.Reference.Commands;
using Mdm.Domain.Kernel;
using Mdm.Domain.Regional;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Reference;

/// <summary>Parámetros comunes de un endpoint de una moneda, que se nombra por su código exacto.</summary>
public readonly record struct CurrencyCall(string Code, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>RS-05 y RS-06; el código solo cuenta al registrar.</summary>
public sealed record CurrencyRequest(string? Code, string? NumericCode, string? Name, int? MinorUnits)
{
    internal static CurrencyData DataOf(CurrencyRequest? body) => new(body?.NumericCode, body?.Name, body?.MinorUnits);
}

/// <summary>Resultado del alta: la moneda se identifica por su código.</summary>
public sealed record CurrencyCreatedResponse(string Code, long Version);

/// <summary>
/// Mantenimiento del catálogo de monedas (RS-05 a RS-08 de API-MDM-006, D-108). Es un dato de la plataforma: solo lo cambia el tenant
/// interno. Toda escritura menos el alta exige <c>If-Match</c> con la versión que da la lista.
/// </summary>
internal static class CurrencyEndpoints
{
    private const string Root = "/api/v1/catalogs/currencies";

    // Un código que no son tres letras mayúsculas no es una ruta de moneda: 404.
    private const string One = "/{code:regex(^[A-Z]{{3}}$)}";

    public static void MapCurrencyWrites(this IEndpointRouteBuilder app)
    {
        var currencies = app.MapGroup(Root).WithTags("RegionalSettings").RequireAuthorization(MdmPolicies.RegionalApprove);
        currencies.MapPost("/", RegisterAsync);
        currencies.MapPut(One, ([AsParameters] CurrencyCall c, [FromBody] CurrencyRequest? body) =>
            ChangeAsync(c, version => new ChangeCurrencyCommand(c.Code, version, CurrencyRequest.DataOf(body))));
        currencies.MapSwitch(One + "/deactivate", active: false);
        currencies.MapSwitch(One + "/activate", active: true);
    }

    // RS-05
    private static async Task<IResult> RegisterAsync([AsParameters] RootCall c, [FromBody] CurrencyRequest? body)
    {
        var created = await c.Sender.Send(new RegisterCurrencyCommand(body?.Code, CurrencyRequest.DataOf(body)), c.Ct).ConfigureAwait(false);
        return created.ToCreated(c.Http, w => new CreatedResource($"{Root}/{w.Code}", w.Version, new CurrencyCreatedResponse(w.Code, w.Version)));
    }

    // RS-07 y RS-08
    private static void MapSwitch(this RouteGroupBuilder currencies, string route, bool active) =>
        currencies.MapPost(route, ([AsParameters] CurrencyCall c, [FromBody] ActionRequest? body) =>
            ChangeAsync(c, version => new SetCurrencyActiveCommand(c.Code, version, active) { Reason = body?.Reason }));

    /// <summary>Lee la precondición y manda la escritura: 204 con el nuevo <c>ETag</c>.</summary>
    private static async Task<IResult> ChangeAsync(CurrencyCall c, Func<long, IRequest<Result<CurrencyWritten>>> command)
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

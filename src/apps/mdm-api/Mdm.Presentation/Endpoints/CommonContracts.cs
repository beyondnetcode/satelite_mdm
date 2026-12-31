
using MediatR;

namespace Mdm.Presentation.Endpoints;

/// <summary>Cuerpo opcional de las acciones (suspender, activar, archivar, aprobar, rechazar).</summary>
public sealed class ActionRequest
{
    public string? Reason { get; init; }
}

/// <summary>Cuerpo de un alta correcta: el identificador y la versión que ya viaja como <c>ETag</c>.</summary>
public sealed record CreatedResponse(Guid Id, long Version);

/// <summary>Página de un listado.</summary>
public sealed record PagedResponse<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount, int TotalPages);

/// <summary>Parámetros de un endpoint sin identificadores de ruta (listado, alta).</summary>
public readonly record struct RootCall(HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

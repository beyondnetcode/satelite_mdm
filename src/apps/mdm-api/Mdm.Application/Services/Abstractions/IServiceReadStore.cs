namespace Mdm.Application.Services.Abstractions;

using Mdm.Application.Services.DTOs;
using Mdm.Domain.Services;

/// <summary>Puerto de lectura de los servicios. Solo ve los del tenant de la petición (ADR-0010).</summary>
public interface IServiceReadStore
{
    /// <summary>La ficha, con lo vigente a <paramref name="today"/>; nula si no existe.</summary>
    Task<ServiceDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct);

    Task<ServiceRows> ListAsync(ServiceFilter filter, ServiceWindow window, CancellationToken ct);

    /// <summary>Hasta <paramref name="take"/> asientos anteriores a <paramref name="before"/>, del más reciente al más antiguo; nulo si el servicio no existe.</summary>
    Task<IReadOnlyList<ServiceHistoryEntryDto>?> ListHistoryAsync(Guid id, (long Before, int Take) window, CancellationToken ct);
}

/// <summary>Campo de orden de S-01; el <c>id</c> desempata siempre.</summary>
public enum ServiceSort
{
    Code,
    Name,
    CreatedAt,
    UpdatedAt,
}

/// <summary>Filtros de S-01 ya validados. <c>Day</c> es el día en que se evalúan las vigencias.</summary>
public sealed record ServiceFilter(DateOnly Day)
{
    public string? Search { get; init; }

    public UsageKind? Usage { get; init; }

    /// <summary>Solo los que se pueden usar ese día en una línea nueva: activos, vigentes y con el uso pedido, o alguno, abierto.</summary>
    public bool UsableOnly { get; init; }

    /// <summary>Nulo: todos menos los descartados.</summary>
    public ServiceStatus? Status { get; init; }

    public bool? ActivationPending { get; init; }

    public string? CategoryCode { get; init; }

    public string? UnitOfMeasureCode { get; init; }

    public bool? IsIntegrated { get; init; }

    /// <summary>Sincronización: los activados alguna vez cuyo último cambio es igual o posterior.</summary>
    public DateTimeOffset? UpdatedSince { get; init; }

    public ServiceSort Sort { get; init; }

    public bool Descending { get; init; }

    public bool IncludeTreatments { get; init; }
}

/// <summary>Última fila vista: el valor por el que se ordena y su id.</summary>
public sealed record ServicePosition(string Key, Guid Id);

/// <summary>Qué tramo se lee: tras una posición o saltando filas.</summary>
public sealed record ServiceWindow(int Take, ServicePosition? After = null, int Skip = 0, bool WithTotal = false);

/// <summary>Filas leídas y la posición de la última, si hay más.</summary>
public sealed record ServiceRows(IReadOnlyList<ServiceSummaryDto> Items, ServicePosition? Last, int? TotalCount);

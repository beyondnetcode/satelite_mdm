namespace Mdm.Application.Parties.Abstractions;

using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Parties;

/// <summary>Puerto de lectura de los lugares de llenado de todas las Parties. Solo ve los del tenant de la petición (ADR-0010).</summary>
public interface IFillingSiteReadStore
{
    /// <summary>Por código e <c>id</c>.</summary>
    Task<FillingSiteRows> SearchAsync(FillingSiteFilter filter, FillingSiteWindow window, CancellationToken ct);

    /// <summary>Los que existen de esos identificadores, por código e <c>id</c>.</summary>
    Task<IReadOnlyList<FillingSiteDto>> FindAsync(IReadOnlyCollection<Guid> ids, DateOnly today, CancellationToken ct);

    /// <summary>¿Geografía tiene ese lugar?</summary>
    Task<bool> PlaceExistsAsync(Guid placeId, CancellationToken ct);
}

/// <summary>Filtros ya validados de F-12 y F-14.</summary>
public sealed record FillingSiteFilter(DateOnly Today)
{
    public Guid? PartyId { get; init; }

    public Guid? EstablishmentId { get; init; }

    /// <summary>Código normalizado: exacto con <c>PartyId</c>, por prefijo sin él.</summary>
    public string? Code { get; init; }

    public FillingSiteStatus? Status { get; init; }

    /// <summary>La sede está en ese lugar de Geografía o en uno de sus descendientes.</summary>
    public Guid? PlaceId { get; init; }
}

/// <summary>Última fila vista.</summary>
public sealed record FillingSitePosition(string Code, Guid Id);

public sealed record FillingSiteWindow(int Take, FillingSitePosition? After = null);

/// <summary>Filas leídas y la posición de la última, si hay más.</summary>
public sealed record FillingSiteRows(IReadOnlyList<FillingSiteDto> Items, FillingSitePosition? Last);

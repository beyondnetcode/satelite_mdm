namespace Mdm.Application.Geography.Abstractions;

using Mdm.Application.Geography.DTOs;
using Mdm.Domain.Geography;

/// <summary>Filtros de TL-01 ya validados y normalizados.</summary>
public sealed record TradeLocationFilter(DateOnly Day)
{
    public string? CountryCode { get; init; }

    /// <summary>Comienzo del UN/LOCODE.</summary>
    public string? CodePrefix { get; init; }

    public string? Name { get; init; }

    /// <summary>Basta con que tenga una de ellas.</summary>
    public IReadOnlyList<TradeFunction> Functions { get; init; } = [];

    public UneceStatus? UneceStatus { get; init; }

    public bool? IsUsable { get; init; }

    public TradeOrigin? Origin { get; init; }
}

/// <summary>Qué trozo de la lista se pide: lo que sigue a <c>After</c>, hasta <c>Take</c> filas.</summary>
public sealed record StoreSlice<TPosition>(TPosition? After, int Take)
    where TPosition : class;

/// <summary>Puerto de lectura de los lugares de comercio (UN/LOCODE). Son lugares de Geografía: su ficha la da <see cref="IPlaceReadStore"/>.</summary>
public interface ITradeLocationReadStore
{
    /// <summary>En orden de UN/LOCODE. Si hay más, <c>Last</c> es la última fila.</summary>
    Task<PlaceRows> SearchAsync(TradeLocationFilter filter, StoreSlice<PlacePosition> slice, CancellationToken ct);

    /// <summary>El lugar con ese UN/LOCODE; nulo si no hay.</summary>
    Task<Guid?> FindByCodeAsync(string unLocode, CancellationToken ct);
}

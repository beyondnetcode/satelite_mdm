namespace Mdm.Application.Geography.Abstractions;

using Mdm.Application.Geography.DTOs;
using Mdm.Domain.Geography;

/// <summary>
/// Puerto de LECTURA de los lugares (API-MDM-003). Son datos de la plataforma: los mismos para todos los tenants (D-069). Nada
/// aquí conoce los niveles de un país concreto: los da su escalera.
/// </summary>
public interface IPlaceReadStore
{
    Task<TerritorialSchemaDto?> GetTerritorialSchemaAsync(string countryCode, CancellationToken ct);

    Task<PlaceRows> ListAsync(PlaceFilter filter, PlaceWindow window, CancellationToken ct);

    Task<PlaceDto?> GetAsync(PlaceLookup lookup, CancellationToken ct);

    /// <summary>Todos los esquemas de código, los de todos los países primero.</summary>
    Task<IReadOnlyList<CodeSchemeDto>> ListCodeSchemesAsync(CancellationToken ct);

    /// <summary>Todas las fuentes, por código.</summary>
    Task<IReadOnlyList<SourceDto>> ListSourcesAsync(CancellationToken ct);

    /// <summary>Quién tiene o tuvo ese código; incluye los vencidos y excluye los que aún no empezaban ese día.</summary>
    Task<IReadOnlyList<PlaceCodeMatchDto>> FindByCodeAsync(CodeLookup lookup, CancellationToken ct);
}

/// <summary>Qué lugar y a qué fecha. Con <c>Full</c>, además sus nombres, sus códigos y cuántos hijos tiene.</summary>
public sealed record PlaceLookup(Guid Id, DateOnly Day, bool Full);

/// <summary>Un código ya normalizado; sin esquema, en cualquiera.</summary>
public sealed record CodeLookup(string Value, string? SchemeCode, DateOnly Day);

/// <summary>Orden de PL-01; siempre desempata el <c>id</c>.</summary>
public enum PlaceSort
{
    Name,
    Path,
    UpdatedAt,
}

/// <summary>Filtros de PL-01 ya validados y normalizados.</summary>
public sealed record PlaceFilter(DateOnly Day)
{
    public string? Name { get; init; }

    public bool NameContains { get; init; }

    public string? SchemeCode { get; init; }

    public string? CodeValue { get; init; }

    public string? PathPrefix { get; init; }

    public Guid? ParentId { get; init; }

    public string? CountryCode { get; init; }

    public PlaceType? Type { get; init; }

    public int? Level { get; init; }

    public IReadOnlyList<PlaceStatus> Statuses { get; init; } = [];

    public bool UsableForAddresses { get; init; }

    public PlaceSort Sort { get; init; }

    public bool Descending { get; init; }
}

/// <summary>Última fila entregada: su clave de orden y su <c>id</c>.</summary>
public sealed record PlacePosition(string Key, Guid Id);

/// <summary>Qué parte del listado se pide.</summary>
public sealed record PlaceWindow(int Take, PlacePosition? After = null, int Skip = 0, bool WithTotal = false);

/// <summary>Filas de una página; <c>Last</c> es nulo si no hay más.</summary>
public sealed record PlaceRows(IReadOnlyList<PlaceSummaryDto> Items, PlacePosition? Last, int? TotalCount);

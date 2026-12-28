namespace Mdm.Application.Locations.Abstractions;

using Mdm.Application.Locations.DTOs;
using Mdm.Domain.Locations;

/// <summary>Puerto de lectura de las ubicaciones. Solo ve las del tenant de la petición (ADR-0010).</summary>
public interface ILocationReadStore
{
    Task<LocationDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct);

    /// <summary>Por código, tras una posición. Trae una fila más si hay otra página.</summary>
    Task<LocationRows> ListAsync(LocationFilter filter, LocationWindow window, CancellationToken ct);

    /// <summary>Quién la usa; nulo si la ubicación no existe.</summary>
    Task<IReadOnlyList<LocationUseDto>?> ListUsesAsync(Guid id, CancellationToken ct);

    Task<IReadOnlyList<LocationCandidateDto>> FindSimilarAsync(LocationLikeness likeness, DateOnly today, CancellationToken ct);

    Task<IReadOnlyList<LocationTypeDto>> ListTypesAsync(CancellationToken ct);

    /// <summary>La licencia de una fuente si permite conservar el punto sin plazo; nula si no.</summary>
    Task<PointLicenseDto?> FindStorableLicenseAsync(string sourceCode, CancellationToken ct);
}

/// <summary>Filtros del listado, ya validados.</summary>
public sealed record LocationFilter(DateOnly Day)
{
    /// <summary>Código, nombre, primera línea de la dirección o un identificador vigente.</summary>
    public string? Search { get; init; }

    public string? TypeCode { get; init; }

    public string? CountryCode { get; init; }

    public Guid? GeoPlaceId { get; init; }

    public LocationStatus? Status { get; init; }

    /// <summary>Identificador vigente exacto; sin sistema de origen, el de cualquiera.</summary>
    public LocationIdentifierKey? Identifier { get; init; }
}

/// <summary>Última fila vista.</summary>
public sealed record LocationPosition(string Code, Guid Id);

public sealed record LocationWindow(int Take, LocationPosition? After = null);

public sealed record LocationRows(IReadOnlyList<LocationDto> Items, LocationPosition? Last);

/// <summary>Con qué se busca un sitio que ya podría estar registrado. Basta con que coincida uno de los tres.</summary>
public sealed record LocationLikeness(string CountryCode)
{
    public const int MaxCandidates = 10;

    public const string ByName = "NAME";
    public const string ByAddress = "ADDRESS";
    public const string ByPoint = "POINT";

    /// <summary>Unos cien metros: el margen con que dos personas marcan el mismo portón.</summary>
    public const decimal NearDegrees = 0.001m;

    public Guid? GeoPlaceId { get; init; }

    public string? Name { get; init; }

    public string? Line1 { get; init; }

    public decimal? Latitude { get; init; }

    public decimal? Longitude { get; init; }

    /// <summary>La que se está editando no es candidata de sí misma.</summary>
    public Guid? ExcludeId { get; init; }
}

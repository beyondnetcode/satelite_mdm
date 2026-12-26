namespace Mdm.Application.Geography.Imports.Abstractions;

using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.Imports.DTOs;
using Mdm.Domain.Geography.Imports;

/// <summary>Filtros de IM-01.</summary>
public sealed record GeoImportFilter(string? SourceCode, ImportStatus? Status);

/// <summary>Filtros de IM-04.</summary>
public sealed record ImportDiffFilter(Guid ImportId)
{
    public DiffKind? Kind { get; init; }

    public bool? RequiresDecision { get; init; }

    public DiffDecision? Decision { get; init; }

    public DiffApplyStatus? ApplyStatus { get; init; }
}

/// <summary>Última diferencia entregada.</summary>
public sealed record DiffPosition(int LineNumber, Guid? Id);

/// <summary>Una página y, si hay más, su última fila.</summary>
public sealed record StorePage<TItem, TPosition>(IReadOnlyList<TItem> Items, TPosition? Last)
    where TPosition : class;

/// <summary>Puerto de LECTURA de los lotes de importación. Son de la plataforma: no llevan tenant.</summary>
public interface IGeoImportReadStore
{
    /// <summary>Del más reciente al más antiguo.</summary>
    Task<StorePage<GeoImportDto, PlacePosition>> ListAsync(GeoImportFilter filter, StoreSlice<PlacePosition> slice, CancellationToken ct);

    Task<GeoImportDto?> GetAsync(Guid id, CancellationToken ct);

    /// <summary>En el orden del archivo; las bajas, sin línea, primero.</summary>
    Task<StorePage<ImportDiffDto, DiffPosition>> ListDiffsAsync(ImportDiffFilter filter, StoreSlice<DiffPosition> slice, CancellationToken ct);
}

namespace Mdm.Application.Geography.Imports.Abstractions;

using Mdm.Domain.Geography.Imports;

/// <summary>Lo que trae una subida, ya comprobado.</summary>
public sealed record NewGeoImport(Guid Id, string SourceCode, string SourceVersion, DateOnly DataCutoffDate, ImportFormat Format)
{
    public string? CountryCode { get; init; }

    public required ImportFile File { get; init; }

    public required string UploadedBy { get; init; }
}

/// <summary>El archivo tal cual se subió y su huella.</summary>
public sealed record ImportFile(string Name, byte[] Content, byte[] Sha256);

/// <summary>Las decisiones de una persona sobre un lote.</summary>
public sealed record DiffDecisionBatch(Guid ImportId, IReadOnlyList<DiffDecisionInput> Decisions, string DecidedBy);

/// <summary>Una decisión sobre una diferencia.</summary>
public sealed record DiffDecisionInput(Guid DiffId, DiffDecision Decision);

/// <summary>Puerto de ESCRITURA de los lotes de importación. Confirma con la unidad de trabajo del alcance.</summary>
public interface IGeoImportRepository
{
    Task<bool> SourceExistsAsync(string sourceCode, CancellationToken ct);

    /// <summary>¿Ese mismo archivo de esa fuente ya está en un lote que no se rechazó ni falló?</summary>
    Task<bool> FileExistsAsync(string sourceCode, byte[] sha256, CancellationToken ct);

    Task AddAsync(NewGeoImport import, CancellationToken ct);

    Task<GeoImport?> GetAsync(Guid id, CancellationToken ct);

    Task UpdateAsync(GeoImport import, CancellationToken ct);

    /// <summary>Anota las decisiones y dice cuántas de ellas faltaban; nulo si alguna diferencia no es de este lote.</summary>
    Task<int?> DecideAsync(DiffDecisionBatch batch, CancellationToken ct);

    /// <summary>¿Cambió algún lugar del lote desde que se calcularon sus diferencias?</summary>
    Task<bool> IsStaleAsync(Guid importId, CancellationToken ct);
}

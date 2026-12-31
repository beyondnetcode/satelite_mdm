namespace Mdm.Application.Geography.Imports.Abstractions;

using Mdm.Domain.Geography.Imports;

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

    /// <summary>Guarda un lote nuevo con su archivo.</summary>
    Task AddAsync(GeoImport import, CancellationToken ct);

    Task<GeoImport?> GetAsync(Guid id, CancellationToken ct);

    Task UpdateAsync(GeoImport import, CancellationToken ct);

    /// <summary>Anota las decisiones y dice cuántas de ellas faltaban; nulo si alguna diferencia no es de este lote.</summary>
    Task<int?> DecideAsync(DiffDecisionBatch batch, CancellationToken ct);

    /// <summary>¿Cambió algún lugar del lote desde que se calcularon sus diferencias?</summary>
    Task<bool> IsStaleAsync(Guid importId, CancellationToken ct);
}

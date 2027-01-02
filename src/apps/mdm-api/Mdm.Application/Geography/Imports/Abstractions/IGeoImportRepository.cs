namespace Mdm.Application.Geography.Imports.Abstractions;

using Mdm.Domain.Geography.Imports;

/// <summary>Las decisiones de una persona sobre un lote.</summary>
public sealed record DiffDecisionBatch(Guid ImportId, IReadOnlyList<DiffDecisionInput> Decisions, string DecidedBy);

/// <summary>Una decisión sobre una diferencia.</summary>
public sealed record DiffDecisionInput(Guid DiffId, DiffDecision Decision);

/// <summary>Un lote de la misma fuente que no se rechazó ni falló. <c>IsFinished</c>: ya se aplicó, con errores o sin ellos.</summary>
public sealed record EarlierImport(Guid Id, bool IsSameFile, bool IsFinished)
{
    /// <summary>Alguien ya lo aprobó, aunque le falte terminar de aplicarse.</summary>
    public bool IsApproved { get; init; }

    public DateOnly DataCutoffDate { get; init; }

    /// <summary>Nulo si el lote no se acotó a un país.</summary>
    public string? CountryCode { get; init; }

    public DateTimeOffset UploadedAt { get; init; }
}

/// <summary>Una línea que un lote no pudo cargar, por no poder leerla o por fallar al aplicarla. <c>IsWholeCountry</c>: avisa de un país que MDM no tenía, y vale por todas las de ese país.</summary>
public sealed record UnloadedLine(int Number, bool IsWholeCountry)
{
    /// <summary>Se aprobó y falló al aplicarse, a menudo porque alguien cambió el lugar a mano mientras tanto.</summary>
    public bool IsFailure { get; init; }
}

/// <summary>Puerto de ESCRITURA de los lotes de importación. Confirma con la unidad de trabajo del alcance.</summary>
public interface IGeoImportRepository
{
    Task<bool> SourceExistsAsync(string sourceCode, CancellationToken ct);

    /// <summary>Los lotes de esa fuente que no se rechazaron ni fallaron, y cuáles traen ese mismo archivo.</summary>
    Task<IReadOnlyList<EarlierImport>> ListEarlierAsync(string sourceCode, byte[] sha256, CancellationToken ct);

    /// <summary>De cada lote, las líneas que no pudo cargar: las ilegibles, la primera de cada país que MDM no tenía activo y las que fallaron al aplicarse.</summary>
    Task<IReadOnlyDictionary<Guid, IReadOnlyList<UnloadedLine>>> ListUnloadedLinesAsync(IReadOnlyCollection<Guid> importIds, CancellationToken ct);

    /// <summary>Los países activos en MDM, por su código de dos letras.</summary>
    Task<IReadOnlySet<string>> ListActiveCountriesAsync(CancellationToken ct);

    /// <summary>Los lugares de comercio que MDM ya tiene con esos códigos, por su código.</summary>
    Task<IReadOnlyDictionary<string, KnownPort>> ListPortsAsync(IReadOnlyCollection<string> codes, CancellationToken ct);

    /// <summary>Guarda un lote nuevo con su archivo.</summary>
    Task AddAsync(GeoImport import, CancellationToken ct);

    Task<GeoImport?> GetAsync(Guid id, CancellationToken ct);

    Task UpdateAsync(GeoImport import, CancellationToken ct);

    /// <summary>Anota las decisiones y dice cuántas de ellas faltaban; nulo si alguna diferencia no es de este lote.</summary>
    Task<int?> DecideAsync(DiffDecisionBatch batch, CancellationToken ct);

    /// <summary>
    /// ¿Cambió algún lugar del lote desde que se calcularon sus diferencias? En un archivo repetido, también si ya se aprobó una edición posterior
    /// de algún país con diferencias sin excluir.
    /// </summary>
    Task<bool> IsStaleAsync(Guid importId, CancellationToken ct);
}

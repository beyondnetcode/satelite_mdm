namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>Fila de <c>mdm_geo.ImportBatches</c>: un archivo de una fuente y cómo va su revisión (MD-MDM-003 §5.7).</summary>
public sealed class ImportBatchRecord : IPlatformRecord
{
    public Guid Id { get; set; }

    public Guid SourceLicenseId { get; set; }

    public string SourceVersion { get; set; } = string.Empty;

    public DateOnly DataCutoffDate { get; set; }

    public byte FormatId { get; set; }

    /// <summary>Nulo si el lote no se acotó a un país.</summary>
    public string? CountryCode { get; set; }

    public string FileName { get; set; } = string.Empty;

    public byte[] FileSha256 { get; set; } = [];

    public long FileSizeBytes { get; set; }

    public byte StatusId { get; set; }

    public int AddedCount { get; set; }

    public int ChangedCount { get; set; }

    public int RemovedCount { get; set; }

    public int SuccessionCount { get; set; }

    public int ErrorCount { get; set; }

    public int PendingDecisionCount { get; set; }

    public int AppliedCount { get; set; }

    public int FailedCount { get; set; }

    public DateTimeOffset UploadedAt { get; set; }

    public string UploadedBy { get; set; } = string.Empty;

    public DateTimeOffset? DecidedAt { get; set; }

    public string? DecidedBy { get; set; }

    public string? DecisionReason { get; set; }

    public string? FailureReason { get; set; }

    public long Version { get; set; }

    public SourceLicenseRecord Source { get; set; } = null!;
}

/// <summary>Fila de <c>mdm_geo.ImportFiles</c>: el archivo tal como se subió. Va aparte para que leer un lote no lo arrastre.</summary>
public sealed class ImportFileRecord : IPlatformRecord
{
    public Guid ImportId { get; set; }

    public byte[] Content { get; set; } = [];
}

/// <summary>Fila de <c>mdm_geo.ImportDiffs</c>: una diferencia entre el archivo y MDM.</summary>
public sealed class ImportDiffRecord : IPlatformRecord
{
    public Guid Id { get; set; }

    public Guid ImportId { get; set; }

    /// <summary>0 en una baja: no está en el archivo.</summary>
    public int LineNumber { get; set; }

    public byte KindId { get; set; }

    public Guid? TargetPlaceId { get; set; }

    public string? CodeValue { get; set; }

    /// <summary>JSON con los campos que cambian.</summary>
    public string? Before { get; set; }

    public string? After { get; set; }

    /// <summary>JSON con todo lo que publica la fuente: es lo que se aplica.</summary>
    public string? Published { get; set; }

    /// <summary>Versión del lugar con que se comparó.</summary>
    public long? BaselineVersion { get; set; }

    public bool RequiresDecision { get; set; }

    public byte? DecisionId { get; set; }

    public string? DecidedBy { get; set; }

    public byte ApplyStatusId { get; set; }

    public string? ApplyError { get; set; }
}

namespace Mdm.Application.Geography.Imports.DTOs;

using System.Text.Json;

/// <summary>Cuántas diferencias tiene un lote y cómo van.</summary>
public sealed record ImportCountsDto(int Added, int Changed, int Removed, int SuccessionProposed, int Errors, int PendingDecisions, int Applied, int Failed);

/// <summary>Un lote de importación (<c>ImportBatch</c> de API-MDM-003).</summary>
public sealed record GeoImportDto(Guid Id, string SourceCode, string SourceVersion, DateOnly DataCutoffDate, string Format)
{
    public string? CountryCode { get; init; }

    public required string FileName { get; init; }

    public required string FileSha256 { get; init; }

    public long FileSizeBytes { get; init; }

    public required string Status { get; init; }

    public required ImportCountsDto Counts { get; init; }

    public DateTimeOffset UploadedAt { get; init; }

    public required string UploadedBy { get; init; }

    public DateTimeOffset? DecidedAt { get; init; }

    public string? DecidedBy { get; init; }

    public string? DecisionReason { get; init; }

    public string? FailureReason { get; init; }

    public long Version { get; init; }
}

/// <summary>Una diferencia (<c>ImportDiff</c>). <c>Before</c> y <c>After</c> traen solo los campos que cambian.</summary>
public sealed record ImportDiffDto(Guid Id, int LineNumber, string Kind)
{
    public Guid? TargetPlaceId { get; init; }

    public string? SchemeCode { get; init; }

    public string? CodeValue { get; init; }

    public JsonElement? Before { get; init; }

    public JsonElement? After { get; init; }

    public bool RequiresDecision { get; init; }

    public string? Decision { get; init; }

    public string? DecidedBy { get; init; }

    public required string ApplyStatus { get; init; }

    public string? ApplyError { get; init; }
}

/// <summary>El lote quedó recibido o aprobado; el trabajo sigue en segundo plano.</summary>
public sealed record ImportAcceptedDto(Guid Id, string Status, long Version);

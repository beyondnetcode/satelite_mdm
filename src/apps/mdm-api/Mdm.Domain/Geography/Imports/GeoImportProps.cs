namespace Mdm.Domain.Geography.Imports;

/// <summary>Lo que decide el ciclo de un lote, inmutable: cada cambio produce una copia. Quién lo subió no cambia nunca.</summary>
public sealed record GeoImportProps : IProps
{
    public required Guid Id { get; init; }

    public required ImportStatus Status { get; init; }

    public required ActorId UploadedBy { get; init; }

    public required int PendingDecisions { get; init; }

    public ImportVerdict? Verdict { get; init; }

    /// <summary>Solo al darlo de alta: leer un lote no arrastra su archivo.</summary>
    public ImportSubmission? Submission { get; init; }

    public string? FailureReason { get; init; }

    public int AppliedCount { get; init; }

    public int FailedCount { get; init; }

    object ICloneable.Clone() => this with { };

    internal static GeoImportProps From(GeoImportState state) => new()
    {
        Id = state.Id,
        Status = state.Status,
        UploadedBy = ActorId.Create(state.UploadedBy),
        PendingDecisions = state.PendingDecisions,
        Verdict = state.Resolution is { } resolution ? ImportVerdict.Create(resolution) : null,
        FailureReason = state.FailureReason,
        AppliedCount = state.AppliedCount,
        FailedCount = state.FailedCount,
    };
}

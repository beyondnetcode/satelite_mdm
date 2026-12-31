using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

namespace Mdm.Domain.Geography.Imports;

/// <summary>Códigos de error de las importaciones (API-MDM-003 §7).</summary>
public static class GeoImportErrors
{
    public const string NotFound = "geo.import.not_found";
    public const string DuplicateFile = "geo.import.duplicate_file";
    public const string FileUnsupported = "geo.import.file_unsupported";
    public const string SourceUnknown = "geo.source.unknown";
    public const string NotReady = "geo.import.not_ready";
    public const string AlreadyDecided = "geo.import.already_decided";
    public const string NotReviewed = "geo.import.not_reviewed";
    public const string Stale = "geo.import.stale";
    public const string SameActor = "geo.import.same_actor";
    public const string DiffNotFound = "geo.import.diff_not_found";
}

/// <summary>Quién aprobó o rechazó el lote, cuándo y por qué.</summary>
public sealed record ImportResolution(string DecidedBy, DateTimeOffset DecidedAt, string? Reason);

/// <summary>Lo guardado de un lote que decide su ciclo.</summary>
public sealed record GeoImportState(Guid Id, ImportStatus Status, string UploadedBy, long Version)
{
    public int PendingDecisions { get; init; }

    public ImportResolution? Resolution { get; init; }
}

/// <summary>
/// Ciclo de un lote de importación (ADR-MDM-002): nada llega al catálogo sin que alguien distinto de quien subió el archivo lo apruebe
/// con todo lo que exige decisión ya decidido. Las diferencias son miles y se guardan aparte; aquí solo vive cuántas faltan.
/// </summary>
public sealed class GeoImport : AggregateRoot<GeoImport, GeoImportProps>
{
    /// <summary>El ciclo entero. Aquí solo se aprueba o se rechaza: los demás pasos los da el procesador en segundo plano, que aún no pasa por el agregado (G-772).</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [ImportStatus.Received] = [ImportStatus.Parsing],
        [ImportStatus.Parsing] = [ImportStatus.ReadyForReview, ImportStatus.Failed],
        [ImportStatus.ReadyForReview] = [ImportStatus.Approved, ImportStatus.Rejected],
        [ImportStatus.Failed] = [],
        [ImportStatus.Approved] = [ImportStatus.Applying],
        [ImportStatus.Applying] = [ImportStatus.Applied, ImportStatus.AppliedWithErrors],
        [ImportStatus.Applied] = [],
        [ImportStatus.AppliedWithErrors] = [],
        [ImportStatus.Rejected] = [],
    };

    private GeoImport(GeoImportState state)
        : base(GeoImportProps.From(state))
    {
        SetId(state.Id.ToString());
        Version = state.Version;
        PersistedVersion = state.Version;
        DefineValidTransitions(Transitions);
    }

    /// <summary>Lo que se guarda.</summary>
    public GeoImportState State => new(Props.Id, Props.Status, Props.UploadedBy.GetValue(), Version)
    {
        PendingDecisions = Props.PendingDecisions,
        Resolution = Props.Verdict?.GetValue(),
    };

    public Guid ImportId => Props.Id;

    public ImportStatus Status => Props.Status;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>La versión con la que se leyó: la que debe seguir en la base al guardar.</summary>
    public long PersistedVersion { get; }

    public static GeoImport Load(GeoImportState state)
    {
        ArgumentNullException.ThrowIfNull(state);
        return new GeoImport(state);
    }

    /// <summary>Anota decisiones; <paramref name="resolved"/> son las que faltaban por decidir.</summary>
    public Result RecordDecisions(int resolved)
    {
        if (Status != ImportStatus.ReadyForReview)
        {
            return Result.Failure(NotReviewable);
        }

        Change(Props with { PendingDecisions = Props.PendingDecisions - resolved });
        return Result.Success();
    }

    /// <summary>Aprueba. <paramref name="isStale"/>: algún lugar cambió desde que se calcularon las diferencias.</summary>
    public Result Approve(ImportResolution resolution, bool isStale)
    {
        ArgumentNullException.ThrowIfNull(resolution);
        var verdict = ImportVerdict.Create(resolution);
        var error = verdict.FirstErrorCode() ?? CheckResolver(resolution, ImportStatus.Approved) ?? CheckReview(isStale);
        if (error is not null)
        {
            return Result.Failure(error);
        }

        Change(Props with { Status = ImportStatus.Approved, Verdict = verdict });
        return Result.Success();
    }

    /// <summary>Rechaza, siempre con motivo.</summary>
    public Result Reject(ImportResolution resolution)
    {
        ArgumentNullException.ThrowIfNull(resolution);
        var verdict = ImportVerdict.Create(resolution);
        var invalid = verdict.FirstErrorCode() ?? ReviewForm.CheckGiven(resolution.Reason);
        if ((invalid ?? CheckResolver(resolution, ImportStatus.Rejected)) is { } error)
        {
            return Result.Failure(error);
        }

        Change(Props with { Status = ImportStatus.Rejected, Verdict = verdict });
        return Result.Success();
    }

    private string? CheckReview(bool isStale)
    {
        if (Props.PendingDecisions > 0)
        {
            return GeoImportErrors.NotReviewed;
        }

        return isStale ? GeoImportErrors.Stale : null;
    }

    /// <summary>¿Puede esta persona aprobar o rechazar el lote? Quien lo subió, no (G-629).</summary>
    private string? CheckResolver(ImportResolution resolution, ImportStatus target)
    {
        if (!CanTransitionTo(Status, target))
        {
            return NotReviewable;
        }

        return Props.UploadedBy.GetValue() == ActorId.Create(resolution.DecidedBy).GetValue() ? GeoImportErrors.SameActor : null;
    }

    /// <summary>Por qué un lote que no está en revisión no admite decisiones.</summary>
    private string NotReviewable => Status.IsDecided ? GeoImportErrors.AlreadyDecided : GeoImportErrors.NotReady;

    private void Change(GeoImportProps next)
    {
        SetProps(next);
        Version++;
        TrackingState.MarkAsDirty();
    }
}

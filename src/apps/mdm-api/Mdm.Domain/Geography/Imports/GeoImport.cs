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
public sealed class GeoImport
{
    private GeoImport(GeoImportState state)
    {
        State = state;
        PersistedVersion = state.Version;
    }

    public GeoImportState State { get; private set; }

    public Guid Id => State.Id;

    public ImportStatus Status => State.Status;

    public long Version => State.Version;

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
        if (CheckCycle() is { } error)
        {
            return Result.Failure(error);
        }

        Change(State with { PendingDecisions = State.PendingDecisions - resolved });
        return Result.Success();
    }

    /// <summary>¿Puede esta persona aprobar o rechazar el lote? Quien lo subió, no (G-629).</summary>
    public string? CheckResolver(ActorId actor)
    {
        ArgumentNullException.ThrowIfNull(actor);
        return CheckCycle() ?? (State.UploadedBy == actor.GetValue() ? GeoImportErrors.SameActor : null);
    }

    /// <summary>Aprueba. <paramref name="isStale"/>: algún lugar cambió desde que se calcularon las diferencias.</summary>
    public Result Approve(ImportResolution resolution, bool isStale)
    {
        ArgumentNullException.ThrowIfNull(resolution);
        var error = CheckResolver(ActorId.Create(resolution.DecidedBy)) ?? CheckReview(isStale);
        if (error is not null)
        {
            return Result.Failure(error);
        }

        Change(State with { Status = ImportStatus.Approved, Resolution = resolution });
        return Result.Success();
    }

    public Result Reject(ImportResolution resolution)
    {
        ArgumentNullException.ThrowIfNull(resolution);
        if (CheckResolver(ActorId.Create(resolution.DecidedBy)) is { } error)
        {
            return Result.Failure(error);
        }

        Change(State with { Status = ImportStatus.Rejected, Resolution = resolution });
        return Result.Success();
    }

    private string? CheckReview(bool isStale)
    {
        if (State.PendingDecisions > 0)
        {
            return GeoImportErrors.NotReviewed;
        }

        return isStale ? GeoImportErrors.Stale : null;
    }

    private string? CheckCycle()
    {
        if (State.Status.IsDecided)
        {
            return GeoImportErrors.AlreadyDecided;
        }

        return Equals(State.Status, ImportStatus.ReadyForReview) ? null : GeoImportErrors.NotReady;
    }

    private void Change(GeoImportState next) => State = next with { Version = State.Version + 1 };
}

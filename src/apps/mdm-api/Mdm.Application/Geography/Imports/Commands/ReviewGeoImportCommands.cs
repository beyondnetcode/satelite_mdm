namespace Mdm.Application.Geography.Imports.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Imports.DTOs;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>Una decisión como llega: el literal lo comprueba el manejador.</summary>
public sealed record DiffDecisionRequest(Guid DiffId, string? Decision);

/// <summary>IM-05: hasta 500 decisiones; o entran todas o ninguna.</summary>
public sealed record DecideImportDiffsCommand(Guid ImportId, long ExpectedVersion, IReadOnlyList<DiffDecisionRequest> Decisions) : ICommand<ImportAcceptedDto>;

/// <summary>IM-06: aprueba; la aplicación sigue en segundo plano.</summary>
public sealed record ApproveGeoImportCommand(Guid ImportId, long ExpectedVersion, string? Reason) : ICommand<ImportAcceptedDto>;

/// <summary>IM-07: rechaza, siempre con motivo.</summary>
public sealed record RejectGeoImportCommand(Guid ImportId, long ExpectedVersion, string? Reason) : ICommand<ImportAcceptedDto>;

/// <summary>Lo común de las tres: el lote existe (404), la versión coincide (412), el ciclo lo admite (409) y queda su asiento.</summary>
#pragma warning disable S107 // Dependencias inyectadas: dónde se guarda, quién actúa y cuándo.
internal sealed class GeoImportReviewer(IGeoImportRepository imports, IUnitOfWork unitOfWork, RequestAudit audit, TimeProvider clock)
#pragma warning restore S107
{
    public const int MaxReason = 500;

    public DateTimeOffset Now
    {
        get
        {
            var now = clock.GetUtcNow();
            return now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMillisecond));
        }
    }

#pragma warning disable S107 // Qué lote, con qué versión, qué asiento deja y qué se hace con él.
    public async Task<Result<ImportAcceptedDto>> ReviewAsync(
        (Guid Id, long Version) target, (string Action, string? Reason) entry, Func<GeoImport, ActorId, Task<Result>> review, CancellationToken ct)
#pragma warning restore S107
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var import = await imports.GetAsync(target.Id, ct).ConfigureAwait(false);
        if (import is null || import.Version != target.Version)
        {
            return Fail(import is null ? GeoImportErrors.NotFound : ApplicationErrors.VersionMismatch);
        }

        var outcome = await review(import, actor.Value).ConfigureAwait(false);
        if (outcome.IsFailure)
        {
            return Fail(outcome.Error);
        }

        await imports.UpdateAsync(import, ct).ConfigureAwait(false);
        audit.Record(new AuditEntry(entry.Action, import.Id, null, actor.Value.GetValue(), entry.Reason));
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<ImportAcceptedDto>.Success(new ImportAcceptedDto(import.Id, import.Status.Name, import.Version));
    }

    public static Result<ImportAcceptedDto> Fail(string error) => Result<ImportAcceptedDto>.Failure(error);

    /// <summary>El motivo sin espacios sobrantes; en blanco es no darlo.</summary>
    public static string? Clean(string? reason) => string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
}

internal sealed class DecideImportDiffsCommandHandler(GeoImportReviewer reviewer, IGeoImportRepository imports)
    : ICommandHandler<DecideImportDiffsCommand, ImportAcceptedDto>
{
    private const int MaxDecisions = 500;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ImportAcceptedDto>> Handle(DecideImportDiffsCommand request, CancellationToken cancellationToken)
    {
        if (request.Decisions.Count is 0 or > MaxDecisions)
        {
            return GeoImportReviewer.Fail(GeoImportValidation.DecisionsCountInvalid);
        }

        if (request.Decisions.Any(d => GeographyLiterals.Find<DiffDecision>(d.Decision) is null))
        {
            return GeoImportReviewer.Fail(GeoImportValidation.DecisionInvalid);
        }

        // La última decisión de una misma diferencia es la que vale.
        var decisions = request.Decisions.GroupBy(d => d.DiffId)
            .Select(g => new DiffDecisionInput(g.Key, GeographyLiterals.Find<DiffDecision>(g.Last().Decision)!)).ToList();
        return await reviewer.ReviewAsync(
            (request.ImportId, request.ExpectedVersion),
            (AuditActions.GeoImportDecided, null),
            async (import, actor) =>
            {
                var resolved = await imports.DecideAsync(new DiffDecisionBatch(import.Id, decisions, actor.GetValue()), cancellationToken).ConfigureAwait(false);
                return resolved is { } count ? import.RecordDecisions(count) : Result.Failure(GeoImportErrors.DiffNotFound);
            },
            cancellationToken).ConfigureAwait(false);
    }
}

internal sealed class ApproveGeoImportCommandHandler(GeoImportReviewer reviewer, IGeoImportRepository imports)
    : ICommandHandler<ApproveGeoImportCommand, ImportAcceptedDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ImportAcceptedDto>> Handle(ApproveGeoImportCommand request, CancellationToken cancellationToken)
    {
        var reason = GeoImportReviewer.Clean(request.Reason);
        if (reason?.Length > GeoImportReviewer.MaxReason)
        {
            return GeoImportReviewer.Fail(DomainErrors.Validation.ReasonTooLong);
        }

        return await reviewer.ReviewAsync(
            (request.ImportId, request.ExpectedVersion),
            (AuditActions.GeoImportApproved, reason),
            async (import, actor) => import.Approve(
                new ImportResolution(actor.GetValue(), reviewer.Now, reason), await imports.IsStaleAsync(import.Id, cancellationToken).ConfigureAwait(false)),
            cancellationToken).ConfigureAwait(false);
    }
}

internal sealed class RejectGeoImportCommandHandler(GeoImportReviewer reviewer) : ICommandHandler<RejectGeoImportCommand, ImportAcceptedDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ImportAcceptedDto>> Handle(RejectGeoImportCommand request, CancellationToken cancellationToken)
    {
        var reason = GeoImportReviewer.Clean(request.Reason);
        if (reason is null or { Length: > GeoImportReviewer.MaxReason })
        {
            return GeoImportReviewer.Fail(reason is null ? GeoImportValidation.ReasonRequired : DomainErrors.Validation.ReasonTooLong);
        }

        return await reviewer.ReviewAsync(
            (request.ImportId, request.ExpectedVersion),
            (AuditActions.GeoImportRejected, reason),
            (import, actor) => Task.FromResult(import.Reject(new ImportResolution(actor.GetValue(), reviewer.Now, reason))),
            cancellationToken).ConfigureAwait(false);
    }
}

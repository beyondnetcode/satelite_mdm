namespace Mdm.Application.Geography.Successions;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>Un participante, como llega.</summary>
public sealed record ParticipantInput(Guid? PlaceId, string? Role)
{
    public bool? Continues { get; init; }

    public Guid? NewParentId { get; init; }

    public CodeRefDto? NewCode { get; init; }

    public string? NewOfficialName { get; init; }
}

/// <summary>SU-02. No cambia ningún lugar.</summary>
public sealed record ProposeSuccessionCommand(string? Type, string? LegalAct, DateOnly? EffectiveOn, IReadOnlyList<ParticipantInput> Participants) : ICommand<GeographyWritten>
{
    public string? Note { get; init; }
}

/// <summary>SU-04. No cambia ninguna dirección: devuelve cuáles hay que revisar.</summary>
public sealed record ApproveSuccessionCommand(Guid SuccessionId, long ExpectedVersion, string? Reason) : ICommand<SuccessionApprovalDto>;

/// <summary>SU-05, siempre con motivo.</summary>
public sealed record RejectSuccessionCommand(Guid SuccessionId, long ExpectedVersion, string? Reason) : ICommand<GeographyWritten>;

/// <summary>SU-08: vuelve a intentar un lugar en fallo.</summary>
public sealed record RetryParticipantCommand(Guid SuccessionId, long ExpectedVersion, Guid ParticipantId) : ICommand<GeographyWritten>
{
    public string? Reason { get; init; }
}

/// <summary>SU-07: anota lo que el dueño decide. La dirección la cambia él después, en su ficha.</summary>
public sealed record ResolveAffectedAddressCommand(Guid SuccessionId, Guid ReviewId, long ExpectedVersion) : ICommand<GeographyWritten>
{
    public string? Decision { get; init; }

    public Guid? TargetPlaceId { get; init; }

    public string? Reason { get; init; }
}

/// <summary>Resultado de aprobar, con la primera página de direcciones del tenant que aprueba y cuántas hay de los demás.</summary>
public sealed record SuccessionApprovalDto(Guid SuccessionId, string Status, long Version, CursorPage<AffectedAddressDto> Affected)
{
    public int TotalCount { get; init; }

    public int OtherTenantsCount { get; init; }
}

internal sealed class ProposeSuccessionCommandHandler(ISuccessionRepository successions, GeographyWriter writer)
    : ICommandHandler<ProposeSuccessionCommand, GeographyWritten>
{
    private const int MaxLegalAct = 300;
    private const int MaxNote = 500;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(ProposeSuccessionCommand request, CancellationToken cancellationToken)
    {
        var actor = writer.Actor();
        var type = GeographyLiterals.Find<SuccessionType>(request.Type);
        if ((actor.IsFailure ? actor.Error : Check(request, type)) is { } error)
        {
            return GeographyWriter.Fail(error);
        }

        var who = actor.Value.GetValue();
        var draft = new SuccessionState(Guid.NewGuid(), type!, SuccessionStatus.Proposed, 0)
        {
            LegalAct = request.LegalAct!.Trim(),
            EffectiveOn = request.EffectiveOn!.Value,
            Note = GeographyWriter.Clean(request.Note),
            ProposedAt = writer.Now,
            ProposedBy = who,
            Participants = [.. request.Participants.Select(ToParticipant)],
        };
        var proposed = Succession.Propose(draft, await successions.DescribeAsync(draft, cancellationToken).ConfigureAwait(false));
        if (proposed.IsFailure)
        {
            return GeographyWriter.Fail(proposed.Error);
        }

        await successions.AddAsync(proposed.Value, cancellationToken).ConfigureAwait(false);
        return await writer.CommitAsync(
            new GeographyWritten(draft.Id, proposed.Value.Version), (AuditActions.GeoSuccessionProposed, who, null), cancellationToken).ConfigureAwait(false);
    }

    private static SuccessionParticipant ToParticipant(ParticipantInput input) =>
        new(Guid.NewGuid(), input.PlaceId!.Value, GeographyLiterals.Find<ParticipantRole>(input.Role)!)
        {
            Continues = input.Continues,
            NewParentId = input.NewParentId,
            NewCode = input.NewCode is { } code ? new SuccessionCode(code.SchemeCode, GeographyText.NormalizeCode(code.Value)) : null,
            NewOfficialName = input.NewOfficialName?.Trim(),
        };

    private static string? Check(ProposeSuccessionCommand r, SuccessionType? type)
    {
        (bool Invalid, string Error)[] rules =
        [
            (type is null, SuccessionErrors.TypeInvalid),
            (GeographyWriter.Clean(r.LegalAct) is null or { Length: > MaxLegalAct }, SuccessionErrors.LegalActInvalid),
            (r.EffectiveOn is null, SuccessionErrors.EffectiveOnRequired),
            (GeographyWriter.Clean(r.Note)?.Length > MaxNote, SuccessionErrors.NoteTooLong),
            (r.Participants.Count is 0 or > Succession.MaxParticipants, SuccessionErrors.ParticipantsCountInvalid),
            (r.Participants.Any(p => p.PlaceId is null), DomainErrors.Validation.IdRequired),
            (r.Participants.Any(p => GeographyLiterals.Find<ParticipantRole>(p.Role) is null), SuccessionErrors.RoleInvalid),
            (r.Participants.Any(p => p.NewOfficialName is not null && PlaceNames.CheckName(p.NewOfficialName) is not null), PlaceNameErrors.NameInvalid),
            (r.Participants.Any(p => p.NewCode is { } c && (string.IsNullOrWhiteSpace(c.SchemeCode) || string.IsNullOrWhiteSpace(c.Value))), SuccessionErrors.CodeInvalidFormat),
        ];
        return Array.Find(rules, x => x.Invalid).Error;
    }
}

/// <summary>Lo común de decidir y reintentar: la sucesión existe (404), la versión coincide (412) y su estado lo admite (409).</summary>
internal sealed class SuccessionReviewer(ISuccessionRepository successions, GeographyWriter writer)
{
#pragma warning disable S107 // Qué se cambia y con qué versión, qué asiento deja, el cambio y la cancelación.
    public async Task<Result<GeographyWritten>> ReviewAsync(
        (Guid Id, long Version) target, (string Action, string? Reason) entry, Func<Succession, SuccessionDecision, Task<Result>> review, CancellationToken ct)
#pragma warning restore S107
    {
        var actor = writer.Actor();
        if (actor.IsFailure)
        {
            return GeographyWriter.Fail(actor.Error);
        }

        var succession = await successions.GetAsync(target.Id, ct).ConfigureAwait(false);
        if (succession is null || succession.Version != target.Version)
        {
            return GeographyWriter.Fail(succession is null ? SuccessionErrors.NotFound : ApplicationErrors.VersionMismatch);
        }

        var (who, reason) = (actor.Value.GetValue(), GeographyWriter.Clean(entry.Reason));
        var outcome = await review(succession, new SuccessionDecision(who, writer.Now, reason)).ConfigureAwait(false);
        if (outcome.IsFailure)
        {
            return GeographyWriter.Fail(outcome.Error);
        }

        await successions.UpdateAsync(succession, ct).ConfigureAwait(false);
        return await writer.CommitAsync(new GeographyWritten(succession.Id, succession.Version), (entry.Action, who, reason), ct).ConfigureAwait(false);
    }
}

internal sealed class ApproveSuccessionCommandHandler(SuccessionReviewer reviewer, ISuccessionRepository successions, ISuccessionReadStore store)
    : ICommandHandler<ApproveSuccessionCommand, SuccessionApprovalDto>
{
    private const int FirstPage = 100;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<SuccessionApprovalDto>> Handle(ApproveSuccessionCommand request, CancellationToken cancellationToken)
    {
        if (GeographyWriter.CheckReason(request.Reason) is { } error)
        {
            return Result<SuccessionApprovalDto>.Failure(error);
        }

        var approved = await reviewer.ReviewAsync(
            (request.SuccessionId, request.ExpectedVersion),
            (AuditActions.GeoSuccessionApproved, request.Reason),
            async (succession, decision) => succession.Approve(
                decision, await successions.DescribeAsync(succession.State, cancellationToken).ConfigureAwait(false)),
            cancellationToken).ConfigureAwait(false);
        if (approved.IsFailure)
        {
            return Result<SuccessionApprovalDto>.Failure(approved.Error);
        }

        var first = await AffectedAddresses.ReadAsync(store, new ListAffectedAddressesQuery(request.SuccessionId) { Limit = FirstPage }, cancellationToken).ConfigureAwait(false);
        var (own, others) = await store.CountAffectedAsync(request.SuccessionId, cancellationToken).ConfigureAwait(false);
        return Result<SuccessionApprovalDto>.Success(
            new SuccessionApprovalDto(request.SuccessionId, SuccessionStatus.Approved.Name, approved.Value.Version, first.Value) { TotalCount = own, OtherTenantsCount = others });
    }
}

internal sealed class RejectSuccessionCommandHandler(SuccessionReviewer reviewer) : ICommandHandler<RejectSuccessionCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(RejectSuccessionCommand request, CancellationToken cancellationToken)
    {
        var error = GeographyWriter.Clean(request.Reason) is null ? GeoImportValidation.ReasonRequired : GeographyWriter.CheckReason(request.Reason);
        return error is not null
            ? GeographyWriter.Fail(error)
            : await reviewer.ReviewAsync(
                (request.SuccessionId, request.ExpectedVersion),
                (AuditActions.GeoSuccessionRejected, request.Reason),
                (succession, decision) => Task.FromResult(succession.Reject(decision)),
                cancellationToken).ConfigureAwait(false);
    }
}

internal sealed class RetryParticipantCommandHandler(SuccessionReviewer reviewer) : ICommandHandler<RetryParticipantCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(RetryParticipantCommand request, CancellationToken cancellationToken) =>
        GeographyWriter.CheckReason(request.Reason) is { } error
            ? GeographyWriter.Fail(error)
            : await reviewer.ReviewAsync(
                (request.SuccessionId, request.ExpectedVersion),
                (AuditActions.GeoSuccessionRetried, request.Reason),
                (succession, _) => Task.FromResult(succession.Retry(request.ParticipantId)),
                cancellationToken).ConfigureAwait(false);
}

internal sealed class ResolveAffectedAddressCommandHandler(ISuccessionRepository successions, ISuccessionReadStore store, GeographyWriter writer)
    : ICommandHandler<ResolveAffectedAddressCommand, GeographyWritten>
{
    /// <summary>La versión de una revisión con decisión; antes de ella, 1.</summary>
    private const long Resolved = 2;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(ResolveAffectedAddressCommand request, CancellationToken cancellationToken)
    {
        var actor = writer.Actor();
        var decision = GeographyLiterals.Find<AddressReviewDecision>(request.Decision);
        var invalid = decision is null ? SuccessionErrors.DecisionInvalid : GeographyWriter.CheckReason(request.Reason);
        if ((actor.IsFailure ? actor.Error : invalid) is { } error)
        {
            return GeographyWriter.Fail(error);
        }

        var succession = await successions.GetAsync(request.SuccessionId, cancellationToken).ConfigureAwait(false);
        var address = succession is null ? null : await store.FindAffectedAsync(succession.Id, request.ReviewId, cancellationToken).ConfigureAwait(false);
        if (Decide(request, (succession, address), decision!) is { } reason)
        {
            return GeographyWriter.Fail(reason);
        }

        return await RecordAsync(
            new AddressReview(request.SuccessionId, request.ReviewId, GeographyLiterals.Find<AddressOwnerType>(address!.OwnerType)!, decision!)
            {
                TargetPlaceId = request.TargetPlaceId,
                ResolvedAt = writer.Now,
                ResolvedBy = actor.Value.GetValue(),
                Reason = GeographyWriter.Clean(request.Reason),
            },
            cancellationToken).ConfigureAwait(false);
    }

    private static string? Decide(ResolveAffectedAddressCommand request, (Succession? Succession, AffectedAddressDto? Address) found, AddressReviewDecision decision)
    {
        if (found.Succession is not { } succession || found.Address is not { } address)
        {
            return found.Succession is null ? SuccessionErrors.NotFound : SuccessionErrors.ReviewNotFound;
        }

        if (address.Version != request.ExpectedVersion)
        {
            return ApplicationErrors.VersionMismatch;
        }

        return address.Version == Resolved ? SuccessionErrors.AlreadyResolved : succession.CheckReview(decision, request.TargetPlaceId);
    }

    private async Task<Result<GeographyWritten>> RecordAsync(AddressReview review, CancellationToken ct)
    {
        await successions.AddReviewAsync(review, ct).ConfigureAwait(false);
        return await writer.CommitAsync(
            new GeographyWritten(review.ReviewId, Resolved), (AuditActions.GeoAddressReviewed, review.ResolvedBy, review.Reason), ct).ConfigureAwait(false);
    }
}

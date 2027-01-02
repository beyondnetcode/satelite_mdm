namespace Mdm.Application.PartyRelationships;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using Mdm.Domain.PartyRelationships;

/// <summary>La relación creada o terminada y su nueva versión.</summary>
public sealed record PartyRelationshipWritten(Guid Id, long Version);

/// <summary>R-02. Sin <c>ValidFrom</c>, desde hoy.</summary>
public sealed record StartPartyRelationshipCommand(Guid? FromPartyId, Guid? ToPartyId, string? KindCode) : ICommand<PartyRelationshipWritten>
{
    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    internal RelationshipTerms ToTerms(DateOnly today) =>
        new(FromPartyId ?? Guid.Empty, ToPartyId ?? Guid.Empty, (KindCode ?? string.Empty).Trim(), new Validity(ValidFrom ?? today, ValidTo));
}

/// <summary>R-04. Sin fecha, hoy; una que aún no empezó queda anulada.</summary>
public sealed record EndPartyRelationshipCommand(Guid RelationshipId, long ExpectedVersion, DateOnly? ValidTo, string? Reason) : ICommand<PartyRelationshipWritten>;

internal sealed class StartPartyRelationshipCommandValidator : AbstractValidator<StartPartyRelationshipCommand>
{
    public StartPartyRelationshipCommandValidator(BusinessClock clock) =>
        RuleFor(c => c).MustHold(c => PartyRelationship.CheckForm(c.ToTerms(clock.Today)));
}

internal sealed class EndPartyRelationshipCommandValidator : AbstractValidator<EndPartyRelationshipCommand>
{
    public EndPartyRelationshipCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Reason).MustBeOptionalReason();
    }
}

internal sealed class StartPartyRelationshipCommandHandler(PartyRelationshipWriter writer) : ICommandHandler<StartPartyRelationshipCommand, PartyRelationshipWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyRelationshipWritten>> Handle(StartPartyRelationshipCommand request, CancellationToken cancellationToken) =>
        writer.StartAsync(request.ToTerms, cancellationToken);
}

internal sealed class EndPartyRelationshipCommandHandler(PartyRelationshipWriter writer) : ICommandHandler<EndPartyRelationshipCommand, PartyRelationshipWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyRelationshipWritten>> Handle(EndPartyRelationshipCommand request, CancellationToken cancellationToken) =>
        writer.EndAsync(request, cancellationToken);
}

/// <summary>Escrituras de una relación: no cambian la versión de ninguno de los dos socios. Una que falla no guarda nada ni deja asiento.</summary>
#pragma warning disable S107 // Dependencias inyectadas: dónde se guarda, quién actúa y cuándo.
internal sealed class PartyRelationshipWriter(
    IPartyRelationshipRepository relationships, IUnitOfWork unitOfWork, RequestAudit audit, BusinessClock clock)
#pragma warning restore S107
{
    /// <summary>Alta: no hay versión que comprobar. Se guarda antes de dejar pasar la siguiente, que depende de esta.</summary>
    public async Task<Result<PartyRelationshipWritten>> StartAsync(Func<DateOnly, RelationshipTerms> read, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor);
        }

        var terms = read(clock.Today);
        var turn = await relationships.LockStartsAsync(terms.KindCode, ct).ConfigureAwait(false);
        await using (turn.ConfigureAwait(false))
        {
            var started = PartyRelationship.Start(terms, await relationships.GetFactsAsync(terms, ct).ConfigureAwait(false), actor.Value);
            if (started.IsFailure)
            {
                return Fail(started);
            }

            await relationships.AddAsync(started.Value, ct).ConfigureAwait(false);
            return await SaveAsync(started.Value, (AuditActions.PartyRelationshipStarted, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
        }
    }

    /// <summary>Existe (404), la fecha no es anterior a su inicio, salvo para anularla (400), la versión coincide (412) y sigue activa (409).</summary>
    public async Task<Result<PartyRelationshipWritten>> EndAsync(EndPartyRelationshipCommand command, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor);
        }

        var relationship = await relationships.GetAsync(command.RelationshipId, ct).ConfigureAwait(false);
        if (relationship is null)
        {
            return Fail(Result.Failure(PartyRelationshipErrors.NotFound));
        }

        var today = clock.Today;
        var error = relationship.CheckEndDate(command.ValidTo, today)
            ?? (relationship.Version == command.ExpectedVersion ? null : ApplicationErrors.VersionMismatch);
        var ended = error is null ? relationship.End(command.ValidTo, today, actor.Value) : Result.Failure(error);
        if (ended.IsFailure)
        {
            return Fail(ended);
        }

        await relationships.UpdateAsync(relationship, ct).ConfigureAwait(false);
        return await SaveAsync(relationship, (AuditActions.PartyRelationshipEnded, actor.Value.GetValue(), command.Reason), ct).ConfigureAwait(false);
    }

    private async Task<Result<PartyRelationshipWritten>> SaveAsync(PartyRelationship relationship, (string Action, string Actor, string? Reason) entry, CancellationToken ct)
    {
        audit.Record(new AuditEntry(entry.Action, relationship.RelationshipId, null, entry.Actor, entry.Reason));
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure
            ? Fail(saved)
            : Result<PartyRelationshipWritten>.Success(new PartyRelationshipWritten(relationship.RelationshipId, relationship.Version));
    }

    private static Result<PartyRelationshipWritten> Fail(Result failed) => Result<PartyRelationshipWritten>.Failure(failed);
}

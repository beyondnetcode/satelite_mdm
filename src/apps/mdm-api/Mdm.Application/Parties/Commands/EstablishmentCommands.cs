namespace Mdm.Application.Parties.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;

/// <summary>P-18: abre una sede.</summary>
public sealed record OpenEstablishmentCommand(Guid PartyId, long ExpectedVersion, string? Code, EstablishmentInput Data) : IPartyWriteCommand;

/// <summary>P-19: cambia una sede.</summary>
public sealed record ChangeEstablishmentCommand(Guid PartyId, long ExpectedVersion, Guid EstablishmentId, EstablishmentInput Data) : IPartyWriteCommand;

/// <summary>P-20 a P-22.</summary>
public enum EstablishmentTransition
{
    Deactivate,
    Reactivate,
    Close,
}

/// <summary>P-20 a P-22: desactiva, reactiva o cierra una sede.</summary>
public sealed record ChangeEstablishmentStatusCommand(Guid PartyId, long ExpectedVersion, Guid EstablishmentId, EstablishmentTransition Transition)
    : IPartyWriteCommand
{
    public string? Reason { get; init; }
}

internal sealed class OpenEstablishmentCommandValidator : AbstractValidator<OpenEstablishmentCommand>
{
    public OpenEstablishmentCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.Code!).MustBeCode();
        RuleFor(c => c.Data).SetValidator(new EstablishmentInputValidator());
    }
}

internal sealed class ChangeEstablishmentCommandValidator : AbstractValidator<ChangeEstablishmentCommand>
{
    public ChangeEstablishmentCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.EstablishmentId).MustBeId();
        RuleFor(c => c.Data).SetValidator(new EstablishmentInputValidator());
    }
}

internal sealed class ChangeEstablishmentStatusCommandValidator : AbstractValidator<ChangeEstablishmentStatusCommand>
{
    public ChangeEstablishmentStatusCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.EstablishmentId).MustBeId();
    }
}

internal sealed class OpenEstablishmentCommandHandler(PartyWriter writer) : ICommandHandler<OpenEstablishmentCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(OpenEstablishmentCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, AuditActions.EstablishmentOpened) { Address = request.Data.Address, LocationId = request.Data.LocationId },
            (party, operation) => party.OpenEstablishment(Code.Create(request.Code), request.Data.ToData(), operation),
            cancellationToken);
}

internal sealed class ChangeEstablishmentCommandHandler(PartyWriter writer) : ICommandHandler<ChangeEstablishmentCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(ChangeEstablishmentCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            Establishments.WriteOf(request, request.EstablishmentId, AuditActions.EstablishmentChanged) with { Address = request.Data.Address, LocationId = request.Data.LocationId },
            (party, operation) => party.ChangeEstablishment(request.EstablishmentId, request.Data.ToData(), operation),
            cancellationToken);
}

internal sealed class ChangeEstablishmentStatusCommandHandler(PartyWriter writer) : ICommandHandler<ChangeEstablishmentStatusCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(ChangeEstablishmentStatusCommand request, CancellationToken cancellationToken)
    {
        var id = request.EstablishmentId;
        (string Action, Func<Party, PartyOperation, Result> Change) step = request.Transition switch
        {
            EstablishmentTransition.Deactivate => (AuditActions.EstablishmentDeactivated, (party, operation) => party.DeactivateEstablishment(id, operation)),
            EstablishmentTransition.Reactivate => (AuditActions.EstablishmentReactivated, (party, operation) => party.ReactivateEstablishment(id, operation)),
            _ => (AuditActions.EstablishmentClosed, (party, operation) => party.CloseEstablishment(id, operation)),
        };
        return writer.WriteAsync(Establishments.WriteOf(request, id, step.Action), step.Change, cancellationToken);
    }
}

internal static class Establishments
{
    public static PartyWrite WriteOf(IPartyWriteCommand command, Guid id, string action) =>
        new(command.PartyId, command.ExpectedVersion, action)
        {
            PartId = id,
            Reason = command.Reason,
            Locate = (party, _) => party.FindEstablishment(id) is null ? PartyErrors.NotFound : null,
        };
}

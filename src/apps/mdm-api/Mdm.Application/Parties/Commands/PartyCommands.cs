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

/// <summary>P-02: alta de una Party con su identificador primario y sus roles iniciales.</summary>
public sealed record RegisterPartyCommand(string? Type, string? Code, string? LegalName, IdentifierInput? PrimaryIdentifier) : ICommand<PartyWritten>
{
    public string? TradeName { get; init; }

    public IReadOnlyList<RoleInput> Roles { get; init; } = [];
}

/// <summary>P-04: cambia la razón social y el nombre comercial.</summary>
public sealed record RenamePartyCommand(Guid PartyId, long ExpectedVersion, string? LegalName, string? TradeName) : IPartyWriteCommand;

/// <summary>P-05 a P-07.</summary>
public enum PartyTransition
{
    Suspend,
    Activate,
    Archive,
}

/// <summary>P-05 a P-07: suspender, activar o archivar.</summary>
public sealed record ChangePartyStatusCommand(Guid PartyId, long ExpectedVersion, PartyTransition Transition) : IPartyWriteCommand
{
    public string? Reason { get; init; }
}

internal sealed class RegisterPartyCommandValidator : AbstractValidator<RegisterPartyCommand>
{
    private const int MaxRoles = 20;

    public RegisterPartyCommandValidator(BusinessClock clock)
    {
        RuleFor(c => c.Type).Must(v => PartyCodes.TypeOf(v) is not null).WithMessage(PartyErrors.Validation.TypeInvalid);
        RuleFor(c => c.Code!).MustBeCode();
        RuleFor(c => c).MustHold(c => PartyName.Create(PartyNameInput.Read(c.LegalName, c.TradeName)).FirstErrorCode());
        RuleFor(c => c.PrimaryIdentifier).NotNull().WithMessage(PartyErrors.Validation.IdentifierValueRequired);
        RuleFor(c => c.PrimaryIdentifier!).SetValidator(new IdentifierInputValidator()).When(c => c.PrimaryIdentifier is not null);
        RuleFor(c => c.Roles).Must(r => r.Count <= MaxRoles).WithMessage(PartyErrors.Validation.RolesTooMany);
        RuleForEach(c => c.Roles).NotNull().WithMessage(PartyErrors.Validation.RoleTypeCodeRequired).SetValidator(new RoleInputValidator(clock));
    }
}

internal sealed class RenamePartyCommandValidator : AbstractValidator<RenamePartyCommand>
{
    public RenamePartyCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c).MustHold(c => PartyName.Create(PartyNameInput.Read(c.LegalName, c.TradeName)).FirstErrorCode());
    }
}

internal sealed class ChangePartyStatusCommandValidator : AbstractValidator<ChangePartyStatusCommand>
{
    public ChangePartyStatusCommandValidator() => this.AddWriteRules();
}

internal static class PartyNameInput
{
    public static PartyNames Read(string? legalName, string? tradeName) =>
        new((legalName ?? string.Empty).Trim(), DomainGuards.NormalizeOptionalText(tradeName));
}

internal sealed class RegisterPartyCommandHandler(PartyWriter writer) : ICommandHandler<RegisterPartyCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(RegisterPartyCommand request, CancellationToken cancellationToken) =>
        writer.RegisterAsync(
            today => new NewParty(
                PartyCodes.TypeOf(request.Type)!,
                Code.Create(request.Code),
                PartyNameInput.Read(request.LegalName, request.TradeName),
                new NewIdentifier(request.PrimaryIdentifier!.ToKey(), request.PrimaryIdentifier.ValidFrom ?? today) { IsPrimary = true },
                [.. request.Roles.Select(r => r.ToRole(today))]),
            cancellationToken);
}

internal sealed class RenamePartyCommandHandler(PartyWriter writer) : ICommandHandler<RenamePartyCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(RenamePartyCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, AuditActions.PartyRenamed),
            (party, operation) => party.Rename(PartyNameInput.Read(request.LegalName, request.TradeName), operation),
            cancellationToken);
}

internal sealed class ChangePartyStatusCommandHandler(PartyWriter writer) : ICommandHandler<ChangePartyStatusCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(ChangePartyStatusCommand request, CancellationToken cancellationToken)
    {
        (string Action, Func<Party, PartyOperation, Result> Change) step = request.Transition switch
        {
            PartyTransition.Suspend => (AuditActions.PartySuspended, (party, operation) => party.Suspend(operation)),
            PartyTransition.Activate => (AuditActions.PartyActivated, (party, operation) => party.Activate(operation)),
            _ => (AuditActions.PartyArchived, (party, operation) => party.Archive(operation)),
        };
        return writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, step.Action) { Reason = request.Reason }, step.Change, cancellationToken);
    }
}

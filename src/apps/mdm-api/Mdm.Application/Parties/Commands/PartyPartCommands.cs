namespace Mdm.Application.Parties.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>P-09: añade un identificador.</summary>
public sealed record AddPartyIdentifierCommand(Guid PartyId, long ExpectedVersion, IdentifierInput Identifier) : IPartyWriteCommand
{
    public bool IsPrimary { get; init; }

    public bool ReplacesPrimary { get; init; }
}

/// <summary>P-12: asigna un rol.</summary>
public sealed record AssignPartyRoleCommand(Guid PartyId, long ExpectedVersion, RoleInput Role) : IPartyWriteCommand;

/// <summary>P-30: clasifica la Party.</summary>
public sealed record ClassifyPartyCommand(Guid PartyId, long ExpectedVersion, string? SchemeCode, string? Value) : IPartyWriteCommand
{
    public DateOnly? ValidFrom { get; init; }

    public bool ReplacesCurrent { get; init; }
}

/// <summary>Parte de la Party cuya vigencia se cierra.</summary>
public enum DatedPart
{
    Identifier,
    Role,
    Classification,
}

/// <summary>P-10, P-15 y P-31: vence un identificador, termina un rol o termina una clasificación. Sin fecha, hoy.</summary>
public sealed record EndPartyPartCommand(Guid PartyId, long ExpectedVersion, DatedPart Part, Guid PartId) : IPartyWriteCommand
{
    public DateOnly? ValidTo { get; init; }

    public string? Reason { get; init; }
}

/// <summary>P-13 y P-14: suspende o reactiva un rol.</summary>
public sealed record SetPartyRoleActiveCommand(Guid PartyId, long ExpectedVersion, Guid RoleId, bool Active) : IPartyWriteCommand
{
    public string? Reason { get; init; }
}

internal sealed class AddPartyIdentifierCommandValidator : AbstractValidator<AddPartyIdentifierCommand>
{
    public AddPartyIdentifierCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.Identifier).SetValidator(new IdentifierInputValidator());
        RuleFor(c => c.ReplacesPrimary).Must((c, replaces) => !replaces || c.IsPrimary)
            .WithMessage(PartyErrors.Validation.ReplacesPrimaryRequiresPrimary);
    }
}

internal sealed class AssignPartyRoleCommandValidator : AbstractValidator<AssignPartyRoleCommand>
{
    public AssignPartyRoleCommandValidator(TimeProvider clock)
    {
        this.AddWriteRules();
        RuleFor(c => c.Role).SetValidator(new RoleInputValidator(clock));
    }
}

internal sealed class ClassifyPartyCommandValidator : AbstractValidator<ClassifyPartyCommand>
{
    public ClassifyPartyCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.SchemeCode).MustBeText(new TextLimit(
            PartyValidationRules.CatalogCodeMaxLength, PartyErrors.Validation.SchemeCodeRequired, PartyErrors.Validation.SchemeCodeTooLong));
        RuleFor(c => c.Value).MustBeText(new TextLimit(
            PartyValidationRules.CatalogCodeMaxLength,
            PartyErrors.Validation.ClassificationValueRequired,
            PartyErrors.Validation.ClassificationValueTooLong));
    }
}

internal sealed class EndPartyPartCommandValidator : AbstractValidator<EndPartyPartCommand>
{
    public EndPartyPartCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.PartId).MustBeId();
    }
}

internal sealed class SetPartyRoleActiveCommandValidator : AbstractValidator<SetPartyRoleActiveCommand>
{
    public SetPartyRoleActiveCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.RoleId).MustBeId();
    }
}

internal sealed class AddPartyIdentifierCommandHandler(PartyWriter writer) : ICommandHandler<AddPartyIdentifierCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(AddPartyIdentifierCommand request, CancellationToken cancellationToken)
    {
        var data = new NewIdentifier(request.Identifier.ToKey(), request.Identifier.ValidFrom ?? writer.Today)
        {
            IsPrimary = request.IsPrimary,
            ReplacesPrimary = request.ReplacesPrimary,
        };
        return writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, AuditActions.PartyIdentifierAdded) { Identifier = data.Key },
            (party, operation) => party.AddIdentifier(data, operation),
            cancellationToken);
    }
}

internal sealed class AssignPartyRoleCommandHandler(PartyWriter writer) : ICommandHandler<AssignPartyRoleCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(AssignPartyRoleCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, AuditActions.PartyRoleAssigned) { CompanyPartyId = request.Role.CompanyPartyId },
            (party, operation) => party.AssignRole(request.Role.ToRole(operation.Today), operation),
            cancellationToken);
}

internal sealed class ClassifyPartyCommandHandler(PartyWriter writer) : ICommandHandler<ClassifyPartyCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(ClassifyPartyCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, AuditActions.PartyClassified),
            (party, operation) => party.Classify(
                new NewClassification(request.SchemeCode!.Trim(), request.Value!.Trim(), request.ValidFrom ?? operation.Today, request.ReplacesCurrent), operation),
            cancellationToken);
}

internal sealed class SetPartyRoleActiveCommandHandler(PartyWriter writer) : ICommandHandler<SetPartyRoleActiveCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(SetPartyRoleActiveCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new PartyWrite(
                request.PartyId, request.ExpectedVersion, request.Active ? AuditActions.PartyRoleActivated : AuditActions.PartyRoleSuspended)
            {
                PartId = request.RoleId,
                Reason = request.Reason,
                Locate = (party, _) => party.FindRole(request.RoleId) is null ? PartyErrors.NotFound : null,
            },
            (party, operation) => request.Active ? party.ActivateRole(request.RoleId, operation) : party.SuspendRole(request.RoleId, operation),
            cancellationToken);
}

internal sealed class EndPartyPartCommandHandler(PartyWriter writer) : ICommandHandler<EndPartyPartCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(EndPartyPartCommand request, CancellationToken cancellationToken)
    {
        var (id, validTo) = (request.PartId, request.ValidTo ?? writer.Today);
        var write = new PartyWrite(request.PartyId, request.ExpectedVersion, ActionOf(request.Part))
        {
            PartId = id,
            Reason = request.Reason,
            Locate = (party, _) => CheckDate(request.Part, ValidityOf(party, request), validTo),
        };
        return writer.WriteAsync(
            write,
            (party, operation) => request.Part switch
            {
                DatedPart.Identifier => party.ExpireIdentifier(id, validTo, operation),
                DatedPart.Role => party.TerminateRole(id, validTo, operation),
                _ => party.EndClassification(id, validTo, operation),
            },
            cancellationToken);
    }

    private static string ActionOf(DatedPart part) => part switch
    {
        DatedPart.Identifier => AuditActions.PartyIdentifierExpired,
        DatedPart.Role => AuditActions.PartyRoleTerminated,
        _ => AuditActions.PartyClassificationEnded,
    };

    private static Validity? ValidityOf(Party party, EndPartyPartCommand request) => request.Part switch
    {
        DatedPart.Identifier => party.FindIdentifier(request.PartId)?.Validity,
        DatedPart.Role => party.FindRole(request.PartId)?.Validity,
        _ => party.FindClassification(request.PartId)?.Validity,
    };

    /// <summary>La parte existe (404) y la fecha cabe en su vigencia (400). Un rol no se alarga al terminarlo.</summary>
    private static string? CheckDate(DatedPart part, Validity? validity, DateOnly validTo)
    {
        if (validity is not { } current)
        {
            return PartyErrors.NotFound;
        }

        if (validTo < current.From)
        {
            return PartyErrors.Validation.ValidToBeforeValidFrom;
        }

        return part == DatedPart.Role && validTo > current.To ? PartyErrors.Validation.ValidToAfterCurrentValidTo : null;
    }
}

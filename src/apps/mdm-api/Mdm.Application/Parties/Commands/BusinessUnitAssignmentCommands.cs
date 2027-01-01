namespace Mdm.Application.Parties.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>Sistema recibido. Sin <c>AddedOn</c>, el mayor entre hoy y el «desde» de la asignación.</summary>
public sealed record SystemUseInput(string? SystemCode, string? SystemInstanceCode = null, DateOnly? AddedOn = null)
{
    internal NewSystemUse ToUse() => new((SystemCode ?? string.Empty).Trim(), DomainGuards.NormalizeOptionalText(SystemInstanceCode), AddedOn);
}

/// <summary>Lo editable de una asignación. Sin <c>Systems</c>, ninguno: en un cambio, se quitan los que tenía.</summary>
public sealed record AssignmentInput(DateOnly? ValidTo = null, string? Observations = null, IReadOnlyList<SystemUseInput?>? Systems = null)
{
    public DateOnly? RemovedOn { get; init; }

    internal AssignmentTerms ToTerms() => new(ValidTo)
    {
        Observations = DomainGuards.NormalizeOptionalText(Observations),
        Systems = [.. (Systems ?? []).Select(s => (s ?? new SystemUseInput(null)).ToUse())],
        RemovedOn = RemovedOn,
    };
}

/// <summary>BU-03. Sin <c>ValidFrom</c>, desde hoy.</summary>
public sealed record AssignBusinessUnitCommand(Guid PartyId, long ExpectedVersion, string? BusinessUnitCode, AssignmentInput Data) : IPartyWriteCommand
{
    public DateOnly? ValidFrom { get; init; }

    internal NewAssignment ToAssignment(DateOnly today) => new((BusinessUnitCode ?? string.Empty).Trim(), ValidFrom ?? today, Data.ToTerms());
}

/// <summary>BU-04.</summary>
public sealed record ChangeBusinessUnitAssignmentCommand(Guid PartyId, long ExpectedVersion, Guid AssignmentId, AssignmentInput Data) : IPartyWriteCommand;

/// <summary>BU-05. Sin fecha, hoy o su «hasta», lo que llegue antes.</summary>
public sealed record EndBusinessUnitAssignmentCommand(Guid PartyId, long ExpectedVersion, Guid AssignmentId) : IPartyWriteCommand
{
    public DateOnly? ValidTo { get; init; }

    public string? Reason { get; init; }
}

internal sealed class AssignBusinessUnitCommandValidator : AbstractValidator<AssignBusinessUnitCommand>
{
    public AssignBusinessUnitCommandValidator(BusinessClock clock)
    {
        this.AddWriteRules();
        RuleFor(c => c).MustHold(c => AssignmentRequest.Create(c.ToAssignment(clock.Today)).FirstErrorCode());
    }
}

internal sealed class ChangeBusinessUnitAssignmentCommandValidator : AbstractValidator<ChangeBusinessUnitAssignmentCommand>
{
    public ChangeBusinessUnitAssignmentCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.AssignmentId).MustBeId();
        RuleFor(c => c.Data).MustHold(d => AssignmentDetails.Create(d.ToTerms()).FirstErrorCode());
    }
}

internal sealed class EndBusinessUnitAssignmentCommandValidator : AbstractValidator<EndBusinessUnitAssignmentCommand>
{
    public EndBusinessUnitAssignmentCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.AssignmentId).MustBeId();
    }
}

internal sealed class AssignBusinessUnitCommandHandler(PartyWriter writer) : ICommandHandler<AssignBusinessUnitCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(AssignBusinessUnitCommand request, CancellationToken cancellationToken)
    {
        var data = request.ToAssignment(writer.Today);
        return writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, AuditActions.PartyBusinessUnitAssigned)
            {
                BusinessUnitCode = data.BusinessUnitCode,
                SystemCodes = Assignments.CodesOf(data.Terms),
                Locate = (party, operation) => party.CheckAssignment(data, operation),
            },
            (party, operation) => party.AssignBusinessUnit(data, operation),
            cancellationToken);
    }
}

internal sealed class ChangeBusinessUnitAssignmentCommandHandler(PartyWriter writer) : ICommandHandler<ChangeBusinessUnitAssignmentCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(ChangeBusinessUnitAssignmentCommand request, CancellationToken cancellationToken)
    {
        var (id, terms) = (request.AssignmentId, request.Data.ToTerms());
        return writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, AuditActions.PartyBusinessUnitChanged)
            {
                PartId = id,
                SystemCodes = Assignments.CodesOf(terms),
                Locate = (party, _) => party.FindAssignment(id) is { } found ? party.CheckAssignmentEnd(found, terms.ValidTo) : PartyErrors.NotFound,
            },
            (party, operation) => party.ChangeAssignment(id, terms, operation),
            cancellationToken);
    }
}

internal sealed class EndBusinessUnitAssignmentCommandHandler(PartyWriter writer) : ICommandHandler<EndBusinessUnitAssignmentCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(EndBusinessUnitAssignmentCommand request, CancellationToken cancellationToken)
    {
        var (id, validTo) = (request.AssignmentId, request.ValidTo);
        return writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, AuditActions.PartyBusinessUnitEnded)
            {
                PartId = id,
                Reason = request.Reason,
                Locate = (party, _) => party.FindAssignment(id) is { } found ? Party.CheckEndDate(found, validTo) : PartyErrors.NotFound,
            },
            (party, operation) => party.EndAssignment(id, validTo, operation),
            cancellationToken);
    }
}

internal static class Assignments
{
    public static IReadOnlyCollection<string> CodesOf(AssignmentTerms terms) => terms.Systems.Select(s => s.SystemCode).ToHashSet(StringComparer.Ordinal);
}

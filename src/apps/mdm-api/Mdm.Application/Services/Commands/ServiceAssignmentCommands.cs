namespace Mdm.Application.Services.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;

/// <summary>Con qué empresa y unidad se asocia el uso. Sin «desde», hoy.</summary>
public sealed record UsageAssignmentInput(Guid? PartyId, string? BusinessUnitCode, DateOnly? ValidFrom, DateOnly? ValidTo)
{
    internal NewUsageAssignment ToData(DateOnly today) => new(
        new CompanyUnit(PartyId ?? Guid.Empty, DomainGuards.NormalizeOptionalText(BusinessUnitCode) ?? string.Empty), new Validity(ValidFrom ?? today, ValidTo));
}

/// <summary>S-26: asocia el uso a una empresa del grupo y una de sus unidades de negocio.</summary>
public sealed record AddUsageAssignmentCommand(Guid ServiceId, long ExpectedVersion, UsageKind Kind, UsageAssignmentInput Assignment) : IServiceWriteCommand;

/// <summary>S-27: termina una asociación. Sin fecha, hoy o su «hasta», lo que llegue antes.</summary>
public sealed record EndUsageAssignmentCommand(Guid ServiceId, long ExpectedVersion, AssignmentRef Target) : IServiceWriteCommand
{
    public DateOnly? ValidTo { get; init; }

    public string? Reason { get; init; }
}

internal sealed class AddUsageAssignmentCommandValidator : AbstractValidator<AddUsageAssignmentCommand>
{
    public AddUsageAssignmentCommandValidator(BusinessClock clock)
    {
        this.AddWriteRules();
        RuleFor(c => c.Assignment).MustHold(a => UsageAssignmentTerms.Create(a.ToData(clock.Today)).FirstErrorCode());
    }
}

internal sealed class EndUsageAssignmentCommandValidator : AbstractValidator<EndUsageAssignmentCommand>
{
    public EndUsageAssignmentCommandValidator() => this.AddWriteRules();
}

internal sealed class AddUsageAssignmentCommandHandler(ServiceWriter writer) : ICommandHandler<AddUsageAssignmentCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(AddUsageAssignmentCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceUsageAssigned)
            {
                Before = (service, _) => service.CheckUsage(request.Kind),
                CompanyUnit = (request.Assignment.ToData(default).Target, request.Assignment.ValidFrom),
            },
            (service, operation) => service.AddAssignment(request.Kind, request.Assignment.ToData(operation.Today), operation),
            cancellationToken);
}

internal sealed class EndUsageAssignmentCommandHandler(ServiceWriter writer) : ICommandHandler<EndUsageAssignmentCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(EndUsageAssignmentCommand request, CancellationToken cancellationToken)
    {
        var (target, reason) = (request.Target, DomainGuards.NormalizeOptionalText(request.Reason));
        return writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceUsageAssignmentEnded)
            {
                Reason = reason,
                PartId = target.AssignmentId,
                Before = (service, _) => service.FindUsage(target.Kind)?.FindAssignment(target.AssignmentId) is { } assignment
                    ? AssignmentPeriod.CheckEndDate(assignment.Validity, request.ValidTo)
                    : ServiceErrors.NotFound,
            },
            (service, operation) => service.EndAssignment(target, new AssignmentEnd(request.ValidTo, reason), operation),
            cancellationToken);
    }
}

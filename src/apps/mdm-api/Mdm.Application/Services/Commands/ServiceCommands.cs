namespace Mdm.Application.Services.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Services;

/// <summary>S-02: alta de un servicio en borrador, con sus usos.</summary>
public sealed record DraftServiceCommand(string? Code, ServiceInput Data) : ICommand<ServiceWritten>
{
    public IReadOnlyList<UsageInput> Usages { get; init; } = [];
}

/// <summary>S-04: cambia los datos del servicio.</summary>
public sealed record ChangeServiceCommand(Guid ServiceId, long ExpectedVersion, ServiceInput Data) : IServiceWriteCommand;

/// <summary>S-05, S-07 y S-10 a S-12.</summary>
public enum ServiceTransition
{
    Discard,
    WithdrawActivation,
    Block,
    Unblock,
    Discontinue,
}

/// <summary>S-05, S-07 y S-10 a S-12: descartar, retirar la solicitud, bloquear, desbloquear o descontinuar.</summary>
public sealed record ChangeServiceStatusCommand(Guid ServiceId, long ExpectedVersion, ServiceTransition Transition) : IServiceWriteCommand
{
    public string? Reason { get; init; }
}

/// <summary>S-06 y S-08: pedir la activación o aprobarla.</summary>
public sealed record ActivateServiceCommand(Guid ServiceId, long ExpectedVersion, bool Approve) : IServiceWriteCommand
{
    public string? Comment { get; init; }
}

/// <summary>S-09: rechazar la activación; el motivo es obligatorio.</summary>
public sealed record RejectServiceActivationCommand(Guid ServiceId, long ExpectedVersion, string? Reason) : IServiceWriteCommand;

internal sealed class DraftServiceCommandValidator : AbstractValidator<DraftServiceCommand>
{
    public DraftServiceCommandValidator(BusinessClock clock)
    {
        RuleFor(c => c.Code).Must(c => !string.IsNullOrWhiteSpace(c)).WithMessage(DomainErrors.Validation.CodeRequired);
        RuleFor(c => c.Data).MustHold(d => ServiceDetails.Create(d.ToData()).FirstErrorCode());
        RuleFor(c => c.Usages).Must(u => u.Count is 1 or 2).WithMessage(ServiceErrors.Validation.UsagesCount);
        RuleForEach(c => c.Usages).NotNull().WithMessage(ServiceErrors.Validation.UsageKindInvalid).SetValidator(new UsageInputValidator(clock));
    }
}

internal sealed class ChangeServiceCommandValidator : AbstractValidator<ChangeServiceCommand>
{
    public ChangeServiceCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.Data).MustHold(d => ServiceDetails.Create(d.ToData()).FirstErrorCode());
        RuleFor(c => c.Data.IsIntegratedLogisticsService).NotNull().WithMessage(ServiceErrors.Validation.IntegratedRequired);
    }
}

internal sealed class ChangeServiceStatusCommandValidator : AbstractValidator<ChangeServiceStatusCommand>
{
    public ChangeServiceStatusCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.Reason).Must(r => !string.IsNullOrWhiteSpace(r)).When(c => c.Transition == ServiceTransition.Discontinue)
            .WithMessage(DomainErrors.Validation.ReasonRequired);
    }
}

internal sealed class ActivateServiceCommandValidator : AbstractValidator<ActivateServiceCommand>
{
    public ActivateServiceCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.Comment).MustBeComment();
    }
}

internal sealed class RejectServiceActivationCommandValidator : AbstractValidator<RejectServiceActivationCommand>
{
    public RejectServiceActivationCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.Reason).Must(r => !string.IsNullOrWhiteSpace(r)).WithMessage(DomainErrors.Validation.ReasonRequired);
    }
}

internal sealed class DraftServiceCommandHandler(ServiceWriter writer) : ICommandHandler<DraftServiceCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(DraftServiceCommand request, CancellationToken cancellationToken) =>
        writer.DraftAsync(
            today => new NewService(ServiceCode.Create(request.Code), request.Data.ToData(), [.. request.Usages.Select(u => u.ToUsage(today))]),
            cancellationToken);
}

internal sealed class ChangeServiceCommandHandler(ServiceWriter writer) : ICommandHandler<ChangeServiceCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(ChangeServiceCommand request, CancellationToken cancellationToken)
    {
        var data = request.Data.ToData();
        return writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceChanged)
            {
                Before = (service, requester) => service.CheckChangeAccess(data, requester.CanApprove),
            },
            (service, operation) => service.Change(data, operation),
            cancellationToken);
    }
}

internal sealed class ChangeServiceStatusCommandHandler(ServiceWriter writer) : ICommandHandler<ChangeServiceStatusCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(ChangeServiceStatusCommand request, CancellationToken cancellationToken)
    {
        var reason = DomainGuards.NormalizeOptionalText(request.Reason);
        (string Action, Func<Service, ServiceOperation, Result> Change) step = request.Transition switch
        {
            ServiceTransition.Discard => (AuditActions.ServiceDiscarded, (service, operation) => service.Discard(reason, operation)),
            ServiceTransition.WithdrawActivation => (AuditActions.ServiceActivationWithdrawn, (service, operation) => service.WithdrawActivation(reason, operation)),
            ServiceTransition.Block => (AuditActions.ServiceBlocked, (service, operation) => service.Block(reason, operation)),
            ServiceTransition.Unblock => (AuditActions.ServiceUnblocked, (service, operation) => service.Unblock(reason, operation)),
            _ => (AuditActions.ServiceDiscontinued, (service, operation) => service.Discontinue(reason!, operation)),
        };
        return writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, step.Action) { Reason = reason }, step.Change, cancellationToken);
    }
}

internal sealed class ActivateServiceCommandHandler(ServiceWriter writer) : ICommandHandler<ActivateServiceCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(ActivateServiceCommand request, CancellationToken cancellationToken)
    {
        var comment = DomainGuards.NormalizeOptionalText(request.Comment);
        return request.Approve
            ? writer.WriteAsync(
                new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceActivated)
                {
                    Before = (service, requester) => service.CheckSecondUser(requester.Actor),
                },
                (service, operation) => service.ApproveActivation(comment, operation),
                cancellationToken)
            : writer.WriteAsync(
                new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceActivationRequested),
                (service, operation) => service.RequestActivation(comment, operation),
                cancellationToken);
    }
}

internal sealed class RejectServiceActivationCommandHandler(ServiceWriter writer) : ICommandHandler<RejectServiceActivationCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(RejectServiceActivationCommand request, CancellationToken cancellationToken)
    {
        var reason = request.Reason!.Trim();
        return writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceActivationRejected)
            {
                Reason = reason,
                Before = (service, requester) => service.CheckSecondUser(requester.Actor),
            },
            (service, operation) => service.RejectActivation(reason, operation),
            cancellationToken);
    }
}

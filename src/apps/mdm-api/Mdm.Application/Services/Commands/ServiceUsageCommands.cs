namespace Mdm.Application.Services.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Services;

/// <summary>S-13: añade al servicio el uso que no tiene.</summary>
public sealed record AddServiceUsageCommand(Guid ServiceId, long ExpectedVersion, UsageInput Usage) : IServiceWriteCommand;

/// <summary>S-14: el tipo de rol que se exige al proveedor; nulo, ninguno.</summary>
public sealed record ChangeServiceUsageCommand(Guid ServiceId, long ExpectedVersion, UsageKind Kind, string? RequiredSupplierRoleTypeCode) : IServiceWriteCommand;

/// <summary>S-15 a S-17.</summary>
public enum UsageTransition
{
    Remove,
    Block,
    Unblock,
}

/// <summary>S-15 a S-17: retirar, bloquear o desbloquear un uso.</summary>
public sealed record ChangeServiceUsageStatusCommand(Guid ServiceId, long ExpectedVersion, UsageKind Kind, UsageTransition Transition) : IServiceWriteCommand
{
    public string? Reason { get; init; }
}

/// <summary>S-18: añade un tratamiento tributario a un uso.</summary>
public sealed record AddTaxTreatmentCommand(Guid ServiceId, long ExpectedVersion, UsageKind Kind, TaxTreatmentInput Treatment) : IServiceWriteCommand;

/// <summary>S-19: vence un tratamiento; sin fecha, hoy.</summary>
public sealed record EndTaxTreatmentCommand(Guid ServiceId, long ExpectedVersion, TreatmentRef Target) : IServiceWriteCommand
{
    public DateOnly? ValidTo { get; init; }

    public string? Reason { get; init; }
}

/// <summary>S-20: borra un tratamiento de un borrador.</summary>
public sealed record RemoveTaxTreatmentCommand(Guid ServiceId, long ExpectedVersion, TreatmentRef Target) : IServiceWriteCommand;

internal sealed class AddServiceUsageCommandValidator : AbstractValidator<AddServiceUsageCommand>
{
    public AddServiceUsageCommandValidator(BusinessClock clock)
    {
        this.AddWriteRules();
        RuleFor(c => c.Usage).SetValidator(new UsageInputValidator(clock));
    }
}

internal sealed class ChangeServiceUsageCommandValidator : AbstractValidator<ChangeServiceUsageCommand>
{
    public ChangeServiceUsageCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c).MustHold(c => Service.CheckForm(new NewUsage(c.Kind, DomainGuards.NormalizeOptionalText(c.RequiredSupplierRoleTypeCode), [])));
    }
}

internal sealed class ChangeServiceUsageStatusCommandValidator : AbstractValidator<ChangeServiceUsageStatusCommand>
{
    public ChangeServiceUsageStatusCommandValidator() => this.AddWriteRules();
}

internal sealed class AddTaxTreatmentCommandValidator : AbstractValidator<AddTaxTreatmentCommand>
{
    public AddTaxTreatmentCommandValidator(BusinessClock clock)
    {
        this.AddWriteRules();
        RuleFor(c => c.Treatment).MustHold(t => TaxTreatmentTerms.Create(t.ToData(clock.Today)).FirstErrorCode());
    }
}

internal sealed class EndTaxTreatmentCommandValidator : AbstractValidator<EndTaxTreatmentCommand>
{
    public EndTaxTreatmentCommandValidator() => this.AddWriteRules();
}

internal sealed class RemoveTaxTreatmentCommandValidator : AbstractValidator<RemoveTaxTreatmentCommand>
{
    public RemoveTaxTreatmentCommandValidator() => this.AddWriteRules();
}

/// <summary>Lo que se comprueba antes de la versión en las escrituras de un uso o de un tratamiento.</summary>
internal static class ServicePartChecks
{
    public static string? CheckUsage(this Service service, UsageKind kind) => service.FindUsage(kind) is null ? ServiceErrors.NotFound : null;

    public static string? CheckTreatment(this Service service, TreatmentRef target) =>
        service.FindUsage(target.Kind)?.FindTreatment(target.TreatmentId) is null ? ServiceErrors.NotFound : null;
}

internal sealed class AddServiceUsageCommandHandler(ServiceWriter writer) : ICommandHandler<AddServiceUsageCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(AddServiceUsageCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceUsageEnabled)
            {
                Before = (service, requester) => service.CheckApprover(requester.CanApprove),
            },
            (service, operation) => service.AddUsage(request.Usage.ToUsage(operation.Today), operation),
            cancellationToken);
}

internal sealed class ChangeServiceUsageCommandHandler(ServiceWriter writer) : ICommandHandler<ChangeServiceUsageCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(ChangeServiceUsageCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceUsageChanged)
            {
                Before = (service, requester) => service.CheckUsage(request.Kind) ?? service.CheckApprover(requester.CanApprove),
            },
            (service, operation) => service.ChangeSupplierRole(request.Kind, DomainGuards.NormalizeOptionalText(request.RequiredSupplierRoleTypeCode), operation),
            cancellationToken);
}

internal sealed class ChangeServiceUsageStatusCommandHandler(ServiceWriter writer) : ICommandHandler<ChangeServiceUsageStatusCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(ChangeServiceUsageStatusCommand request, CancellationToken cancellationToken)
    {
        var (kind, reason) = (request.Kind, DomainGuards.NormalizeOptionalText(request.Reason));
        (string Action, Func<Service, ServiceOperation, Result> Change) step = request.Transition switch
        {
            UsageTransition.Remove => (AuditActions.ServiceUsageRemoved, (service, operation) => service.RemoveUsage(kind, operation)),
            UsageTransition.Block => (AuditActions.ServiceUsageBlocked, (service, operation) => service.BlockUsage(kind, reason, operation)),
            _ => (AuditActions.ServiceUsageUnblocked, (service, operation) => service.UnblockUsage(kind, reason, operation)),
        };
        return writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, step.Action)
            {
                Reason = reason,
                // Bloquear y desbloquear ya exigen aprobar en la ruta.
                Before = (service, requester) => service.CheckUsage(kind)
                    ?? (request.Transition == UsageTransition.Remove ? service.CheckApprover(requester.CanApprove) : null),
            },
            step.Change,
            cancellationToken);
    }
}

internal sealed class AddTaxTreatmentCommandHandler(ServiceWriter writer) : ICommandHandler<AddTaxTreatmentCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(AddTaxTreatmentCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceTaxTreatmentAdded)
            {
                Before = (service, requester) => service.CheckUsage(request.Kind) ?? service.CheckApprover(requester.CanApprove),
            },
            (service, operation) => service.AddTreatment(request.Kind, request.Treatment.ToData(operation.Today), operation),
            cancellationToken);
}

internal sealed class EndTaxTreatmentCommandHandler(ServiceWriter writer) : ICommandHandler<EndTaxTreatmentCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(EndTaxTreatmentCommand request, CancellationToken cancellationToken)
    {
        var (target, reason) = (request.Target, DomainGuards.NormalizeOptionalText(request.Reason));
        return writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceTaxTreatmentEnded)
            {
                Reason = reason,
                TreatmentId = target.TreatmentId,
                Before = (service, requester) => service.CheckTreatment(target)
                    ?? Service.CheckEndDate(
                        service.FindUsage(target.Kind)!.FindTreatment(target.TreatmentId)!, request.ValidTo ?? requester.Today, requester.Today)
                    ?? service.CheckApprover(requester.CanApprove),
            },
            (service, operation) => service.EndTreatment(target, new TreatmentEnd(request.ValidTo ?? operation.Today, reason), operation),
            cancellationToken);
    }
}

internal sealed class RemoveTaxTreatmentCommandHandler(ServiceWriter writer) : ICommandHandler<RemoveTaxTreatmentCommand, ServiceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceWritten>> Handle(RemoveTaxTreatmentCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new ServiceWrite(request.ServiceId, request.ExpectedVersion, AuditActions.ServiceTaxTreatmentRemoved)
            {
                TreatmentId = request.Target.TreatmentId,
                Before = (service, _) => service.CheckTreatment(request.Target),
            },
            (service, operation) => service.RemoveTreatment(request.Target, operation),
            cancellationToken);
}

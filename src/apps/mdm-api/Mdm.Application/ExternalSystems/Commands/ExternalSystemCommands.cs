namespace Mdm.Application.ExternalSystems.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;

/// <summary>C-10.</summary>
public sealed record RegisterExternalSystemCommand(string? Code, ExternalSystemInput Data) : ICommand<ExternalSystemWritten>;

/// <summary>C-11: reemplaza los datos.</summary>
public sealed record ChangeExternalSystemCommand(string Code, long ExpectedVersion, ExternalSystemInput Data) : ICommand<ExternalSystemWritten>;

/// <summary>C-12 y C-13.</summary>
public sealed record SetExternalSystemActiveCommand(string Code, long ExpectedVersion, bool Active) : ICommand<ExternalSystemWritten>
{
    public string? Reason { get; init; }
}

internal sealed class RegisterExternalSystemCommandValidator : AbstractValidator<RegisterExternalSystemCommand>
{
    public RegisterExternalSystemCommandValidator()
    {
        RuleFor(c => c.Code).MustBeCode();
        RuleFor(c => c.Data).SetValidator(new ExternalSystemInputValidator());
    }
}

internal sealed class ChangeExternalSystemCommandValidator : AbstractValidator<ChangeExternalSystemCommand>
{
    public ChangeExternalSystemCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Data).SetValidator(new ExternalSystemInputValidator());
    }
}

internal sealed class SetExternalSystemActiveCommandValidator : AbstractValidator<SetExternalSystemActiveCommand>
{
    public SetExternalSystemActiveCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Reason).MustBeOptionalReason();
    }
}

internal sealed class RegisterExternalSystemCommandHandler(ExternalSystemWriter writer) : ICommandHandler<RegisterExternalSystemCommand, ExternalSystemWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ExternalSystemWritten>> Handle(RegisterExternalSystemCommand request, CancellationToken cancellationToken) =>
        writer.RegisterAsync(SystemCode.Create(request.Code), request.Data.ToData(), cancellationToken);
}

internal sealed class ChangeExternalSystemCommandHandler(ExternalSystemWriter writer) : ICommandHandler<ChangeExternalSystemCommand, ExternalSystemWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ExternalSystemWritten>> Handle(ChangeExternalSystemCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new ExternalSystemWrite(request.Code, request.ExpectedVersion, AuditActions.ExternalSystemChanged),
            (system, actor) => system.Change(request.Data.ToData(system.Data), actor),
            cancellationToken);
}

internal sealed class SetExternalSystemActiveCommandHandler(ExternalSystemWriter writer) : ICommandHandler<SetExternalSystemActiveCommand, ExternalSystemWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ExternalSystemWritten>> Handle(SetExternalSystemActiveCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new ExternalSystemWrite(
                request.Code, request.ExpectedVersion, request.Active ? AuditActions.ExternalSystemActivated : AuditActions.ExternalSystemDeactivated, request.Reason),
            (system, actor) => request.Active ? system.Activate(actor) : system.Deactivate(actor),
            cancellationToken);
}

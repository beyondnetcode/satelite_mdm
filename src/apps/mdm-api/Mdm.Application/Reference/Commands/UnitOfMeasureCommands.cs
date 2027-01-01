namespace Mdm.Application.Reference.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Units;

/// <summary>SC-12. Sin <c>Active</c>, nace desactivada.</summary>
public sealed record RegisterUnitOfMeasureCommand(string? Code, UnitOfMeasureInput Data) : ICommand<UnitOfMeasureWritten>
{
    public bool? Active { get; init; }
}

/// <summary>SC-13: reemplaza los datos. <c>BodyCode</c>, si llega, tiene que ser el de la ruta; sin <c>Active</c>, el estado no cambia.</summary>
public sealed record ChangeUnitOfMeasureCommand(string Code, long ExpectedVersion, UnitOfMeasureInput Data) : ICommand<UnitOfMeasureWritten>
{
    public string? BodyCode { get; init; }

    public bool? Active { get; init; }
}

/// <summary>SC-14 y SC-15.</summary>
public sealed record SetUnitOfMeasureActiveCommand(string Code, long ExpectedVersion, bool Active) : ICommand<UnitOfMeasureWritten>;

internal sealed class RegisterUnitOfMeasureCommandValidator : AbstractValidator<RegisterUnitOfMeasureCommand>
{
    public RegisterUnitOfMeasureCommandValidator()
    {
        RuleFor(c => c.Code).MustBeCode();
        RuleFor(c => c.Data).SetValidator(new UnitOfMeasureInputValidator());
    }
}

internal sealed class ChangeUnitOfMeasureCommandValidator : AbstractValidator<ChangeUnitOfMeasureCommand>
{
    public ChangeUnitOfMeasureCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Data).SetValidator(new UnitOfMeasureInputValidator());
    }
}

internal sealed class SetUnitOfMeasureActiveCommandValidator : AbstractValidator<SetUnitOfMeasureActiveCommand>
{
    public SetUnitOfMeasureActiveCommandValidator() => RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
}

internal sealed class RegisterUnitOfMeasureCommandHandler(UnitOfMeasureWriter writer) : ICommandHandler<RegisterUnitOfMeasureCommand, UnitOfMeasureWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<UnitOfMeasureWritten>> Handle(RegisterUnitOfMeasureCommand request, CancellationToken cancellationToken) =>
        writer.RegisterAsync(
            new NewUnitOfMeasure(UnitCode.Create(request.Code), request.Data.ToData(), UnitStatus.Of(request.Active ?? false)), cancellationToken);
}

internal sealed class ChangeUnitOfMeasureCommandHandler(UnitOfMeasureWriter writer) : ICommandHandler<ChangeUnitOfMeasureCommand, UnitOfMeasureWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<UnitOfMeasureWritten>> Handle(ChangeUnitOfMeasureCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new UnitOfMeasureWrite(request.Code, request.ExpectedVersion, AuditActions.UnitOfMeasureChanged),
            (unit, actor) => IsAnotherCode(request.BodyCode, unit)
                ? Result.Failure(UnitOfMeasureErrors.CodeImmutable)
                : unit.Change(request.Data.ToData(), StatusOf(request.Active), actor),
            cancellationToken);

    private static bool IsAnotherCode(string? bodyCode, UnitOfMeasure unit) =>
        bodyCode is not null && UnitCode.Create(bodyCode).GetValue() != unit.Code.GetValue();

    private static UnitStatus? StatusOf(bool? active) => active is { } value ? UnitStatus.Of(value) : null;
}

internal sealed class SetUnitOfMeasureActiveCommandHandler(UnitOfMeasureWriter writer) : ICommandHandler<SetUnitOfMeasureActiveCommand, UnitOfMeasureWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<UnitOfMeasureWritten>> Handle(SetUnitOfMeasureActiveCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new UnitOfMeasureWrite(
                request.Code, request.ExpectedVersion, request.Active ? AuditActions.UnitOfMeasureActivated : AuditActions.UnitOfMeasureDeactivated),
            (unit, actor) => request.Active ? unit.Activate(actor) : unit.Deactivate(actor),
            cancellationToken);
}

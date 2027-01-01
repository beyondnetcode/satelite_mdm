namespace Mdm.Application.BusinessUnits;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>Lo editable que llega de una unidad.</summary>
public sealed record BusinessUnitInput(string? Name, string? Description)
{
    internal BusinessUnitData ToData() => new(Domain.Kernel.ValueObjects.Name.Create(Name), UnitDescription.Create(Description));
}

/// <summary>C-28.</summary>
public sealed record RegisterBusinessUnitCommand(string? Code, BusinessUnitInput Data) : ICommand<BusinessUnitWritten>;

/// <summary>C-29.</summary>
public sealed record ChangeBusinessUnitCommand(string Code, long ExpectedVersion, BusinessUnitInput Data) : ICommand<BusinessUnitWritten>;

/// <summary>C-30 y C-31.</summary>
public sealed record SetBusinessUnitActiveCommand(string Code, long ExpectedVersion, bool Active) : ICommand<BusinessUnitWritten>;

internal sealed class BusinessUnitInputValidator : AbstractValidator<BusinessUnitInput>
{
    public BusinessUnitInputValidator()
    {
        RuleFor(u => u.Name).MustHold(v => Name.Create(v).FirstErrorCode());
        RuleFor(u => u.Description).MustHold(v => UnitDescription.Create(v).FirstErrorCode());
    }
}

internal sealed class RegisterBusinessUnitCommandValidator : AbstractValidator<RegisterBusinessUnitCommand>
{
    public RegisterBusinessUnitCommandValidator()
    {
        RuleFor(c => c.Code).MustBeCode();
        RuleFor(c => c.Data).SetValidator(new BusinessUnitInputValidator());
    }
}

internal sealed class ChangeBusinessUnitCommandValidator : AbstractValidator<ChangeBusinessUnitCommand>
{
    public ChangeBusinessUnitCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Data).SetValidator(new BusinessUnitInputValidator());
    }
}

internal sealed class SetBusinessUnitActiveCommandValidator : AbstractValidator<SetBusinessUnitActiveCommand>
{
    public SetBusinessUnitActiveCommandValidator() => RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
}

internal sealed class RegisterBusinessUnitCommandHandler(BusinessUnitWriter writer) : ICommandHandler<RegisterBusinessUnitCommand, BusinessUnitWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<BusinessUnitWritten>> Handle(RegisterBusinessUnitCommand request, CancellationToken cancellationToken) =>
        writer.RegisterAsync(BusinessUnitCode.Create(request.Code), request.Data.ToData(), cancellationToken);
}

internal sealed class ChangeBusinessUnitCommandHandler(BusinessUnitWriter writer) : ICommandHandler<ChangeBusinessUnitCommand, BusinessUnitWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<BusinessUnitWritten>> Handle(ChangeBusinessUnitCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new BusinessUnitWrite(request.Code, request.ExpectedVersion, AuditActions.BusinessUnitChanged),
            (unit, actor) => unit.Change(request.Data.ToData(), actor),
            cancellationToken);
}

internal sealed class SetBusinessUnitActiveCommandHandler(BusinessUnitWriter writer) : ICommandHandler<SetBusinessUnitActiveCommand, BusinessUnitWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<BusinessUnitWritten>> Handle(SetBusinessUnitActiveCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new BusinessUnitWrite(
                request.Code, request.ExpectedVersion, request.Active ? AuditActions.BusinessUnitActivated : AuditActions.BusinessUnitDeactivated),
            (unit, actor) => request.Active ? unit.Activate(actor) : unit.Deactivate(actor),
            cancellationToken);
}

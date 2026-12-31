namespace Mdm.Application.Reference.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Regional;

/// <summary>RS-05.</summary>
public sealed record RegisterCurrencyCommand(string? Code, CurrencyData Data) : ICommand<CurrencyWritten>;

/// <summary>RS-06: reemplaza los datos; el código no cambia.</summary>
public sealed record ChangeCurrencyCommand(string Code, long ExpectedVersion, CurrencyData Data) : ICommand<CurrencyWritten>;

/// <summary>RS-07 y RS-08.</summary>
public sealed record SetCurrencyActiveCommand(string Code, long ExpectedVersion, bool Active) : ICommand<CurrencyWritten>
{
    public string? Reason { get; init; }
}

internal sealed class CurrencyDataValidator : AbstractValidator<CurrencyData>
{
    public CurrencyDataValidator()
    {
        RuleFor(d => d.NumericCode).MustHold(v => CurrencyNumericCode.Create(v).FirstErrorCode());
        RuleFor(d => d.Name).MustHold(v => Name.Create(v).FirstErrorCode());
        RuleFor(d => d.MinorUnits).MustHold(v => MinorUnits.Create(v).FirstErrorCode());
    }
}

internal sealed class RegisterCurrencyCommandValidator : AbstractValidator<RegisterCurrencyCommand>
{
    public RegisterCurrencyCommandValidator()
    {
        RuleFor(c => c.Code).MustHold(v => CurrencyCode.Create(v).FirstErrorCode());
        RuleFor(c => c.Data).SetValidator(new CurrencyDataValidator());
    }
}

internal sealed class ChangeCurrencyCommandValidator : AbstractValidator<ChangeCurrencyCommand>
{
    public ChangeCurrencyCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Data).SetValidator(new CurrencyDataValidator());
    }
}

internal sealed class SetCurrencyActiveCommandValidator : AbstractValidator<SetCurrencyActiveCommand>
{
    public SetCurrencyActiveCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Reason).MustBeOptionalReason();
    }
}

internal sealed class RegisterCurrencyCommandHandler(CurrencyWriter writer) : ICommandHandler<RegisterCurrencyCommand, CurrencyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<CurrencyWritten>> Handle(RegisterCurrencyCommand request, CancellationToken cancellationToken) =>
        writer.RegisterAsync(CurrencyCode.Create(request.Code), request.Data, cancellationToken);
}

internal sealed class ChangeCurrencyCommandHandler(CurrencyWriter writer) : ICommandHandler<ChangeCurrencyCommand, CurrencyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<CurrencyWritten>> Handle(ChangeCurrencyCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new CurrencyWrite(request.Code, request.ExpectedVersion, AuditActions.CurrencyChanged),
            async (currency, actor) =>
            {
                var changed = currency.Change(request.Data, actor);
                return changed.IsFailure ? changed : await writer.CheckNumericCodeAsync(currency, cancellationToken).ConfigureAwait(false);
            },
            cancellationToken);
}

internal sealed class SetCurrencyActiveCommandHandler(CurrencyWriter writer, ICurrencyRepository currencies) : ICommandHandler<SetCurrencyActiveCommand, CurrencyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<CurrencyWritten>> Handle(SetCurrencyActiveCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new CurrencyWrite(
                request.Code, request.ExpectedVersion, request.Active ? AuditActions.CurrencyActivated : AuditActions.CurrencyDeactivated, request.Reason),
            async (currency, actor) => request.Active
                ? currency.Activate(actor)
                : currency.Deactivate(await currencies.IsInUseAsync(request.Code, cancellationToken).ConfigureAwait(false), actor),
            cancellationToken);
}

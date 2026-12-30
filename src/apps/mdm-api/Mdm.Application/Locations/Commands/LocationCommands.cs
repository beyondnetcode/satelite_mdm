namespace Mdm.Application.Locations.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Application.Locations;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Escritura sobre una ubicación existente.</summary>
public interface ILocationWriteCommand : ICommand<LocationWritten>
{
    Guid LocationId { get; }

    long ExpectedVersion { get; }

    /// <summary>Motivo declarado, para la pista de auditoría.</summary>
    string? Reason => null;
}

/// <summary>LO-02.</summary>
public sealed record RegisterLocationCommand(string? Code, LocationInput Data) : ICommand<LocationWritten>;

/// <summary>LO-04: corrige los datos.</summary>
public sealed record ChangeLocationCommand(Guid LocationId, long ExpectedVersion, LocationInput Data) : ILocationWriteCommand;

/// <summary>LO-05 y LO-06.</summary>
public sealed record SetLocationActiveCommand(Guid LocationId, long ExpectedVersion, bool Active) : ILocationWriteCommand
{
    public string? Reason { get; init; }
}

/// <summary>LO-07.</summary>
public sealed record AddLocationIdentifierCommand(Guid LocationId, long ExpectedVersion, LocationIdentifierInput Data) : ILocationWriteCommand;

/// <summary>LO-08. Sin fecha, hoy.</summary>
public sealed record EndLocationIdentifierCommand(Guid LocationId, long ExpectedVersion, Guid IdentifierId) : ILocationWriteCommand
{
    public DateOnly? ValidTo { get; init; }

    public string? Reason { get; init; }
}

internal static class LocationCommandRules
{
    public static void AddWriteRules<T>(this AbstractValidator<T> validator)
        where T : ILocationWriteCommand
    {
        validator.RuleFor(c => c.LocationId).MustBeId();
        validator.RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        validator.RuleFor(c => c.Reason).MustBeOptionalReason();
    }
}

internal sealed class RegisterLocationCommandValidator : AbstractValidator<RegisterLocationCommand>
{
    public RegisterLocationCommandValidator(TimeProvider clock)
    {
        RuleFor(c => c.Code!).MustBeCode();
        RuleFor(c => c.Data).SetValidator(new LocationInputValidator(clock));
    }
}

internal sealed class ChangeLocationCommandValidator : AbstractValidator<ChangeLocationCommand>
{
    public ChangeLocationCommandValidator(TimeProvider clock)
    {
        this.AddWriteRules();
        RuleFor(c => c.Data).SetValidator(new LocationInputValidator(clock));
    }
}

internal sealed class SetLocationActiveCommandValidator : AbstractValidator<SetLocationActiveCommand>
{
    public SetLocationActiveCommandValidator() => this.AddWriteRules();
}

internal sealed class AddLocationIdentifierCommandValidator : AbstractValidator<AddLocationIdentifierCommand>
{
    public AddLocationIdentifierCommandValidator(TimeProvider clock)
    {
        this.AddWriteRules();
        RuleFor(c => c.Data).SetValidator(new LocationIdentifierInputValidator(clock));
    }
}

internal sealed class EndLocationIdentifierCommandValidator : AbstractValidator<EndLocationIdentifierCommand>
{
    public EndLocationIdentifierCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.IdentifierId).MustBeId();
    }
}

internal sealed class RegisterLocationCommandHandler(LocationWriter writer) : ICommandHandler<RegisterLocationCommand, LocationWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<LocationWritten>> Handle(RegisterLocationCommand request, CancellationToken cancellationToken) =>
        writer.RegisterAsync(Code.Create(request.Code), request.Data, cancellationToken);
}

internal sealed class ChangeLocationCommandHandler(LocationWriter writer) : ICommandHandler<ChangeLocationCommand, LocationWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<LocationWritten>> Handle(ChangeLocationCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new LocationWrite(request.LocationId, request.ExpectedVersion, AuditActions.LocationChanged) { Input = request.Data },
            (location, operation) =>
            {
                // Sin fecha de inicio, conserva la que tenía: corregir no la mueve a hoy.
                var data = writer.DataOf(request.Data);
                var from = request.Data.ValidFrom ?? location.Data.Validity.From;
                return data.Validity.To < from
                    ? Result.Failure(PartyErrors.Validation.ValidToBeforeValidFrom)
                    : location.Change(data with { Validity = data.Validity with { From = from } }, operation);
            },
            cancellationToken);
}

internal sealed class SetLocationActiveCommandHandler(LocationWriter writer) : ICommandHandler<SetLocationActiveCommand, LocationWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<LocationWritten>> Handle(SetLocationActiveCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new LocationWrite(
                request.LocationId, request.ExpectedVersion, request.Active ? AuditActions.LocationActivated : AuditActions.LocationDeactivated)
            {
                Reason = request.Reason,
            },
            (location, operation) => request.Active ? location.Activate(operation) : location.Deactivate(operation),
            cancellationToken);
}

internal sealed class AddLocationIdentifierCommandHandler(LocationWriter writer) : ICommandHandler<AddLocationIdentifierCommand, LocationWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<LocationWritten>> Handle(AddLocationIdentifierCommand request, CancellationToken cancellationToken)
    {
        var key = request.Data.ToKey();
        var validity = new Validity(request.Data.ValidFrom ?? writer.Today, request.Data.ValidTo);
        return writer.WriteAsync(
            new LocationWrite(request.LocationId, request.ExpectedVersion, AuditActions.LocationIdentifierAdded) { Identifier = (key, validity) },
            (location, operation) => location.AddIdentifier(key, validity, operation),
            cancellationToken);
    }
}

internal sealed class EndLocationIdentifierCommandHandler(LocationWriter writer) : ICommandHandler<EndLocationIdentifierCommand, LocationWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<LocationWritten>> Handle(EndLocationIdentifierCommand request, CancellationToken cancellationToken)
    {
        var validTo = request.ValidTo ?? writer.Today;
        return writer.WriteAsync(
            new LocationWrite(request.LocationId, request.ExpectedVersion, AuditActions.LocationIdentifierEnded)
            {
                IdentifierId = request.IdentifierId,
                Reason = request.Reason,
            },
            (location, operation) => validTo < location.FindIdentifier(request.IdentifierId)!.Validity.From
                ? Result.Failure(PartyErrors.Validation.ValidToBeforeValidFrom)
                : location.EndIdentifier(request.IdentifierId, validTo, operation),
            cancellationToken);
    }
}

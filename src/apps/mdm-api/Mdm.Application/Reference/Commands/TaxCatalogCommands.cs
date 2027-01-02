namespace Mdm.Application.Reference.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.Validators;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.TaxCatalogs;

/// <summary>SC-16 y SC-21. Sin <c>Active</c>, nace desactivado.</summary>
public sealed record RegisterTaxCatalogEntryCommand(TaxCatalogKind Kind, string? CountryCode, string? Code) : ICommand<TaxCatalogWritten>
{
    public string? OfficialCode { get; init; }

    public string? Name { get; init; }

    public bool? Active { get; init; }

    /// <summary>Solo en un código de detracción, y opcionales.</summary>
    public IReadOnlyList<DetractionRateInput?>? Rates { get; init; }
}

/// <summary>
/// SC-18 y SC-23: cambia el nombre y, en un código de detracción, reemplaza todos los tramos, que son obligatorios. <c>BodyCode</c>, si llega,
/// tiene que ser el de la ruta; sin <c>Active</c>, el estado no cambia.
/// </summary>
public sealed record ChangeTaxCatalogEntryCommand(TaxCatalogKey Key, long ExpectedVersion, string? Name) : ICommand<TaxCatalogWritten>
{
    public string? BodyCode { get; init; }

    public bool? Active { get; init; }

    public IReadOnlyList<DetractionRateInput?>? Rates { get; init; }
}

/// <summary>SC-19, SC-20, SC-24 y SC-25.</summary>
public sealed record SetTaxCatalogEntryActiveCommand(TaxCatalogKey Key, long ExpectedVersion, bool Active) : ICommand<TaxCatalogWritten>;

/// <summary>SC-26 y SC-27: quien lo pide contrastó el código con la fuente oficial (G-807).</summary>
public sealed record VerifyTaxCatalogEntryCommand(TaxCatalogKey Key, long ExpectedVersion) : ICommand<TaxCatalogWritten>;

internal sealed class RegisterTaxCatalogEntryCommandValidator : AbstractValidator<RegisterTaxCatalogEntryCommand>
{
    public RegisterTaxCatalogEntryCommandValidator()
    {
        RuleFor(c => c.Code).MustHold(CheckCode);
        RuleFor(c => c.CountryCode).MustHold(CountryForm.Check);
        RuleFor(c => c.OfficialCode).MustHold(CheckOfficialCode);
        RuleFor(c => c.Name).MustHold(v => Name.Create(v).FirstErrorCode());
    }

    /// <summary>El de estos catálogos es más corto que el general. El patrón es una regla, no una forma: 422.</summary>
    private static string? CheckCode(string? value) =>
        value?.Trim().Length > TextRule.CatalogCodeMaxLength ? DomainErrors.Validation.CodeTooLong : Code.Create(value).FirstErrorCode();

    private static string? CheckOfficialCode(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return TaxCatalogErrors.Validation.OfficialCodeRequired;
        }

        return value.Trim().Length > OfficialTaxCode.MaxLength ? TaxCatalogErrors.Validation.OfficialCodeTooLong : null;
    }
}

internal sealed class ChangeTaxCatalogEntryCommandValidator : AbstractValidator<ChangeTaxCatalogEntryCommand>
{
    public ChangeTaxCatalogEntryCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Name).MustHold(v => Name.Create(v).FirstErrorCode());
    }
}

internal sealed class SetTaxCatalogEntryActiveCommandValidator : AbstractValidator<SetTaxCatalogEntryActiveCommand>
{
    public SetTaxCatalogEntryActiveCommandValidator() => RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
}

internal sealed class VerifyTaxCatalogEntryCommandValidator : AbstractValidator<VerifyTaxCatalogEntryCommand>
{
    public VerifyTaxCatalogEntryCommandValidator() => RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
}

internal sealed class RegisterTaxCatalogEntryCommandHandler(TaxCatalogWriter writer) : ICommandHandler<RegisterTaxCatalogEntryCommand, TaxCatalogWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<TaxCatalogWritten>> Handle(RegisterTaxCatalogEntryCommand request, CancellationToken cancellationToken)
    {
        var rates = DetractionRateForm.Read(request.Rates, required: false);
        if (rates.IsFailure)
        {
            return Result<TaxCatalogWritten>.Failure(rates);
        }

        var entry = new NewTaxCatalogEntry(request.Kind, request.CountryCode!, TaxCatalogCode.Create(request.Code))
        {
            OfficialCode = OfficialTaxCode.Create(request.OfficialCode),
            Name = Name.Create(request.Name),
            Status = TaxCatalogStatus.Of(request.Active ?? false),
            Rates = rates.Value,
        };
        return await writer.RegisterAsync(entry, cancellationToken).ConfigureAwait(false);
    }
}

internal sealed class ChangeTaxCatalogEntryCommandHandler(TaxCatalogWriter writer) : ICommandHandler<ChangeTaxCatalogEntryCommand, TaxCatalogWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<TaxCatalogWritten>> Handle(ChangeTaxCatalogEntryCommand request, CancellationToken cancellationToken)
    {
        var rates = DetractionRateForm.Read(request.Rates, required: request.Key.Kind == TaxCatalogKind.DetractionCode);
        if (rates.IsFailure)
        {
            return Result<TaxCatalogWritten>.Failure(rates);
        }

        var change = new TaxCatalogChange(Name.Create(request.Name), request.Active is { } active ? TaxCatalogStatus.Of(active) : null, rates.Value)
        {
            Code = request.BodyCode is null ? null : TaxCatalogCode.Create(request.BodyCode),
        };
        return await writer.WriteAsync(
            new TaxCatalogWrite(request.Key, request.ExpectedVersion, AuditActions.TaxCatalogSteps.Changed),
            (entry, operation) => entry.Change(change, operation),
            cancellationToken).ConfigureAwait(false);
    }
}

internal sealed class SetTaxCatalogEntryActiveCommandHandler(TaxCatalogWriter writer) : ICommandHandler<SetTaxCatalogEntryActiveCommand, TaxCatalogWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<TaxCatalogWritten>> Handle(SetTaxCatalogEntryActiveCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new TaxCatalogWrite(
                request.Key, request.ExpectedVersion, request.Active ? AuditActions.TaxCatalogSteps.Activated : AuditActions.TaxCatalogSteps.Deactivated),
            (entry, operation) => request.Active ? entry.Activate(operation) : entry.Deactivate(operation),
            cancellationToken);
}

internal sealed class VerifyTaxCatalogEntryCommandHandler(TaxCatalogWriter writer) : ICommandHandler<VerifyTaxCatalogEntryCommand, TaxCatalogWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<TaxCatalogWritten>> Handle(VerifyTaxCatalogEntryCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new TaxCatalogWrite(request.Key, request.ExpectedVersion, AuditActions.TaxCatalogSteps.Verified),
            (entry, operation) => entry.Verify(operation),
            cancellationToken);
}

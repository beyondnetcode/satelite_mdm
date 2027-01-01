namespace Mdm.Application.Reference.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.ServiceCategories;

/// <summary>SC-07. Sin <c>Active</c>, nace desactivada.</summary>
public sealed record RegisterServiceCategoryCommand(string? Code, string? Name) : ICommand<ServiceCategoryWritten>
{
    public bool? Active { get; init; }
}

/// <summary>SC-08: cambia el nombre. <c>BodyCode</c>, si llega, tiene que ser el de la ruta; sin <c>Active</c>, el estado no cambia.</summary>
public sealed record ChangeServiceCategoryCommand(string Code, long ExpectedVersion, string? Name) : ICommand<ServiceCategoryWritten>
{
    public string? BodyCode { get; init; }

    public bool? Active { get; init; }
}

/// <summary>SC-09 y SC-10.</summary>
public sealed record SetServiceCategoryActiveCommand(string Code, long ExpectedVersion, bool Active) : ICommand<ServiceCategoryWritten>;

internal sealed class RegisterServiceCategoryCommandValidator : AbstractValidator<RegisterServiceCategoryCommand>
{
    public RegisterServiceCategoryCommandValidator()
    {
        RuleFor(c => c.Code).MustBeCode();
        RuleFor(c => c.Name).MustHold(v => Name.Create(v).FirstErrorCode());
    }
}

internal sealed class ChangeServiceCategoryCommandValidator : AbstractValidator<ChangeServiceCategoryCommand>
{
    public ChangeServiceCategoryCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Name).MustHold(v => Name.Create(v).FirstErrorCode());
    }
}

internal sealed class SetServiceCategoryActiveCommandValidator : AbstractValidator<SetServiceCategoryActiveCommand>
{
    public SetServiceCategoryActiveCommandValidator() => RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
}

internal sealed class RegisterServiceCategoryCommandHandler(ServiceCategoryWriter writer) : ICommandHandler<RegisterServiceCategoryCommand, ServiceCategoryWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceCategoryWritten>> Handle(RegisterServiceCategoryCommand request, CancellationToken cancellationToken) =>
        writer.RegisterAsync(
            new NewServiceCategory(CategoryCode.Create(request.Code), Name.Create(request.Name), CategoryStatus.Of(request.Active ?? false)), cancellationToken);
}

internal sealed class ChangeServiceCategoryCommandHandler(ServiceCategoryWriter writer) : ICommandHandler<ChangeServiceCategoryCommand, ServiceCategoryWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceCategoryWritten>> Handle(ChangeServiceCategoryCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new ServiceCategoryWrite(request.Code, request.ExpectedVersion, AuditActions.ServiceCategoryChanged),
            (category, actor) => IsAnotherCode(request.BodyCode, category)
                ? Result.Failure(ServiceCategoryErrors.CodeImmutable)
                : category.Change(Name.Create(request.Name), StatusOf(request.Active), actor),
            cancellationToken);

    private static bool IsAnotherCode(string? bodyCode, ServiceCategory category) =>
        bodyCode is not null && CategoryCode.Create(bodyCode).GetValue() != category.Code.GetValue();

    private static CategoryStatus? StatusOf(bool? active) => active is { } value ? CategoryStatus.Of(value) : null;
}

internal sealed class SetServiceCategoryActiveCommandHandler(ServiceCategoryWriter writer) : ICommandHandler<SetServiceCategoryActiveCommand, ServiceCategoryWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ServiceCategoryWritten>> Handle(SetServiceCategoryActiveCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            new ServiceCategoryWrite(
                request.Code, request.ExpectedVersion, request.Active ? AuditActions.ServiceCategoryActivated : AuditActions.ServiceCategoryDeactivated),
            (category, actor) => request.Active ? category.Activate(actor) : category.Deactivate(actor),
            cancellationToken);
}

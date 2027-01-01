namespace Mdm.Application.ExternalReferences;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Services;

/// <summary>La referencia creada o desvinculada y su nueva versión.</summary>
public sealed record ExternalReferenceWritten(Guid Id, long Version);

/// <summary>X-02 y S-23. Un tipo de objeto que no existe llega como <see cref="ExternalObjectKinds.None"/>.</summary>
public sealed record LinkExternalReferenceCommand(ExternalKey Key, ReferenceTarget Target) : ICommand<ExternalReferenceWritten>;

/// <summary>X-04 y, con servicio, S-24.</summary>
public sealed record UnlinkExternalReferenceCommand(Guid ReferenceId, long ExpectedVersion, string? Reason) : ICommand<ExternalReferenceWritten>
{
    public Guid? ServiceId { get; init; }
}

internal sealed class UnlinkExternalReferenceCommandValidator : AbstractValidator<UnlinkExternalReferenceCommand>
{
    public UnlinkExternalReferenceCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Reason).MustBeOptionalReason();
    }
}

internal sealed class LinkExternalReferenceCommandHandler(ExternalReferenceWriter writer) : ICommandHandler<LinkExternalReferenceCommand, ExternalReferenceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ExternalReferenceWritten>> Handle(LinkExternalReferenceCommand request, CancellationToken cancellationToken) =>
        writer.LinkAsync(request, cancellationToken);
}

internal sealed class UnlinkExternalReferenceCommandHandler(ExternalReferenceWriter writer) : ICommandHandler<UnlinkExternalReferenceCommand, ExternalReferenceWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<ExternalReferenceWritten>> Handle(UnlinkExternalReferenceCommand request, CancellationToken cancellationToken) =>
        writer.UnlinkAsync(request, cancellationToken);
}

/// <summary>Escrituras de una referencia: no cambian la versión del objeto vinculado. Una que falla no guarda nada ni deja asiento.</summary>
internal sealed class ExternalReferenceWriter(IExternalReferenceRepository references, IUnitOfWork unitOfWork, RequestAudit audit)
{
    /// <summary>Forma (400), el servicio de la ruta (404) y lo que decide el dominio: el catálogo y el objeto (422) y la clave (409).</summary>
    public async Task<Result<ExternalReferenceWritten>> LinkAsync(LinkExternalReferenceCommand command, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor);
        }

        var (key, target) = command;
        if (ExternalReference.CheckForm(key, target) is { } invalid)
        {
            return Fail(Result.Failure(invalid.Code, [new(ApplicationErrors.FieldDetail, invalid.Field)]));
        }

        var facts = await references.GetFactsAsync(key, target, ct).ConfigureAwait(false);
        if (facts.Target is null && target.Kind == ExternalObjectKinds.Service)
        {
            return Fail(Result.Failure(ServiceErrors.NotFound));
        }

        var linked = ExternalReference.Link(key, target, facts, actor.Value);
        if (linked.IsFailure)
        {
            return Fail(linked);
        }

        await references.AddAsync(linked.Value, ct).ConfigureAwait(false);
        return await SaveAsync(linked.Value, (AuditActions.ExternalReferenceLinked, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
    }

    /// <summary>Existe (404), la versión coincide (412) y sigue vinculada (409).</summary>
    public async Task<Result<ExternalReferenceWritten>> UnlinkAsync(UnlinkExternalReferenceCommand command, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor);
        }

        var reference = await references.GetAsync(command.ReferenceId, command.ServiceId, ct).ConfigureAwait(false);
        if (reference is null)
        {
            return Fail(Result.Failure(ExternalReferenceErrors.NotFound));
        }

        var unlinked = reference.Version == command.ExpectedVersion ? reference.Unlink(actor.Value) : Result.Failure(ApplicationErrors.VersionMismatch);
        if (unlinked.IsFailure)
        {
            return Fail(unlinked);
        }

        await references.UpdateAsync(reference, ct).ConfigureAwait(false);
        return await SaveAsync(reference, (AuditActions.ExternalReferenceUnlinked, actor.Value.GetValue(), command.Reason), ct).ConfigureAwait(false);
    }

    private async Task<Result<ExternalReferenceWritten>> SaveAsync(ExternalReference reference, (string Action, string Actor, string? Reason) entry, CancellationToken ct)
    {
        audit.Record(new AuditEntry(entry.Action, reference.ReferenceId, null, entry.Actor, entry.Reason));
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure
            ? Fail(saved)
            : Result<ExternalReferenceWritten>.Success(new ExternalReferenceWritten(reference.ReferenceId, reference.Version));
    }

    private static Result<ExternalReferenceWritten> Fail(Result failed) => Result<ExternalReferenceWritten>.Failure(failed);
}

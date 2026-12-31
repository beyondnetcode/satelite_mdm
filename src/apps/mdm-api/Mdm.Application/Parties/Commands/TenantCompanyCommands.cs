namespace Mdm.Application.Parties.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>
/// P-33: dice qué socio es la empresa del tenant (D-080). El tenant sale del portador, nunca de la petición. Sin
/// <c>ExpectedVersion</c> es el primer vínculo; con ella, un cambio.
/// </summary>
public sealed record LinkTenantCompanyCommand(Guid PartyId, long? ExpectedVersion) : ICommand<TenantCompanyLinked>;

/// <summary>El vínculo guardado; <c>Created</c> si el tenant no tenía ninguno.</summary>
public sealed record TenantCompanyLinked(Guid PartyId, long Version, bool Created);

/// <summary>P-34: el tenant deja de tener empresa. El socio no cambia.</summary>
public sealed record UnlinkTenantCompanyCommand(long ExpectedVersion, string? Reason = null) : ICommand;

internal sealed class LinkTenantCompanyCommandValidator : AbstractValidator<LinkTenantCompanyCommand>
{
    public LinkTenantCompanyCommandValidator()
    {
        RuleFor(c => c.PartyId).MustBeId();
        RuleFor(c => c.ExpectedVersion).Must(v => v is null or > 0).WithMessage(ApplicationErrors.Validation.ExpectedVersionInvalid);
    }
}

internal sealed class UnlinkTenantCompanyCommandValidator : AbstractValidator<UnlinkTenantCompanyCommand>
{
    public UnlinkTenantCompanyCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        RuleFor(c => c.Reason).MustBeOptionalReason();
    }
}

/// <summary>
/// Orden de los errores, como en las demás escrituras de Party: la versión (412) y después el socio (422). Un cambio deja dos
/// asientos, uno por socio: así la historia de cada uno está completa.
/// </summary>
#pragma warning disable S107 // Dependencias inyectadas: dónde se guarda, quién actúa y cuándo.
internal sealed class LinkTenantCompanyCommandHandler(
    ITenantCompanyRepository companies, IPartyRepository parties, IUnitOfWork unitOfWork, RequestAudit audit, TimeProvider clock)
#pragma warning restore S107
    : ICommandHandler<LinkTenantCompanyCommand, TenantCompanyLinked>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<TenantCompanyLinked>> Handle(LinkTenantCompanyCommand request, CancellationToken cancellationToken)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var current = await companies.GetAsync(cancellationToken).ConfigureAwait(false);
        if (current?.Version != request.ExpectedVersion)
        {
            return Fail(ApplicationErrors.VersionMismatch);
        }

        var previous = current?.PartyId;
        var party = await parties.GetAsync(request.PartyId, cancellationToken).ConfigureAwait(false);
        var day = BusinessClock.Today(clock);
        var linked = current is null
            ? TenantCompany.Link(party, day, clock.GetUtcNow(), actor.Value)
            : Changed(current, current.Change(party, day, actor.Value));
        if (linked.IsFailure)
        {
            return Fail(linked.Error);
        }

        await (current is null ? companies.AddAsync(linked.Value, cancellationToken) : companies.UpdateAsync(linked.Value, cancellationToken))
            .ConfigureAwait(false);
        Record(previous, request.PartyId, actor.Value.GetValue());
        var saved = await unitOfWork.TrySaveAsync(cancellationToken).ConfigureAwait(false);
        return saved.IsFailure
            ? Fail(saved.Error)
            : Result<TenantCompanyLinked>.Success(new TenantCompanyLinked(request.PartyId, linked.Value.Version, current is null));
    }

    private void Record(Guid? previous, Guid partyId, string actor)
    {
        if (previous is { } old && old != partyId)
        {
            audit.Record(new AuditEntry(AuditActions.TenantCompanyUnlinked, old, null, actor, null));
        }

        audit.Record(new AuditEntry(AuditActions.TenantCompanyLinked, partyId, null, actor, null));
    }

    private static Result<TenantCompany> Changed(TenantCompany company, Result outcome) =>
        outcome.IsFailure ? Result<TenantCompany>.Failure(outcome.Error) : Result<TenantCompany>.Success(company);

    private static Result<TenantCompanyLinked> Fail(string error) => Result<TenantCompanyLinked>.Failure(error);
}

internal sealed class UnlinkTenantCompanyCommandHandler(ITenantCompanyRepository companies, IUnitOfWork unitOfWork, RequestAudit audit)
    : ICommandHandler<UnlinkTenantCompanyCommand>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result> Handle(UnlinkTenantCompanyCommand request, CancellationToken cancellationToken)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Result.Failure(actor.Error);
        }

        var current = await companies.GetAsync(cancellationToken).ConfigureAwait(false);
        if (current is null)
        {
            return Result.Failure(PartyErrors.TenantCompanyNotFound);
        }

        if (current.Version != request.ExpectedVersion)
        {
            return Result.Failure(ApplicationErrors.VersionMismatch);
        }

        await companies.RemoveAsync(current, cancellationToken).ConfigureAwait(false);
        audit.Record(new AuditEntry(AuditActions.TenantCompanyUnlinked, current.PartyId, null, actor.Value.GetValue(), request.Reason));
        return await unitOfWork.TrySaveAsync(cancellationToken).ConfigureAwait(false);
    }
}

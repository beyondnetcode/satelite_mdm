namespace Mdm.Application.PartyRelationships;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.PartyRelationships;

/// <summary>El tipo de relación cambiado y su nueva versión.</summary>
public sealed record RelationshipKindWritten(string Code, long Version);

/// <summary>C-24: los roles admitidos de los dos extremos, enteros.</summary>
public sealed record ChangeRoleRulesCommand(string Code, long ExpectedVersion) : ICommand<RelationshipKindWritten>
{
    public IReadOnlyList<string?>? From { get; init; }

    public IReadOnlyList<string?>? To { get; init; }
}

/// <summary>C-25: la regla propuesta, sin guardarla. Un extremo nulo es su regla actual; vacío, sin regla.</summary>
public sealed record GetRoleRulesImpactQuery(string Code) : IQuery<RelationshipKindImpactDto>
{
    public IReadOnlyList<string?>? From { get; init; }

    public IReadOnlyList<string?>? To { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }
}

/// <summary>
/// Extremo de una relación vigente o por empezar que dejaría de cumplir la regla propuesta; <c>RoleTypeCodes</c>, los que salen y tiene vigentes
/// hoy o, si aún no empieza, el día en que empieza.
/// </summary>
public sealed record RelationshipKindImpactItemDto(Guid RelationshipId, string End, Guid PartyId, string Code)
{
    public required string LegalName { get; init; }

    /// <summary>El «desde» de la relación: posterior a hoy si aún no empieza.</summary>
    public DateOnly ValidFrom { get; init; }

    public IReadOnlyList<string> RoleTypeCodes { get; init; } = [];
}

/// <summary>C-25. Los conteos son de todos los tenants, porque la regla también; las filas, solo de los socios del tenant que pregunta.</summary>
public sealed record RelationshipKindImpactDto(string KindCode, int RelationshipCount, int AffectedCount, IReadOnlyList<RelationshipKindImpactItemDto> Items)
{
    /// <summary>Relaciones afectadas de todos los tenants; <c>AffectedCount</c> cuenta extremos.</summary>
    public int AffectedRelationshipCount { get; init; }

    /// <summary>De ellas, las de otros tenants: se cuentan y no se nombran (ADR-0010).</summary>
    public int OtherTenantsRelationshipCount { get; init; }

    public string? NextCursor { get; init; }

    public bool HasMore { get; init; }
}

/// <summary>Última fila vista; <c>EndId</c>, el de <see cref="RelationshipEnd"/>.</summary>
public sealed record ImpactPosition(string PartyCode, Guid RelationshipId, int EndId);

public sealed record ImpactWindow(int Take, ImpactPosition? After = null);

/// <summary>Conteos, filas leídas y la posición de la última, si hay más.</summary>
public sealed record ImpactRows(int RelationshipCount, int AffectedCount, IReadOnlyList<RelationshipKindImpactItemDto> Items)
{
    public int AffectedRelationshipCount { get; init; }

    public int OtherTenantsRelationshipCount { get; init; }

    public ImpactPosition? Last { get; init; }
}

/// <summary>La regla que se propone para un tipo y el día en que se contrasta.</summary>
public sealed record ProposedRules(RelationshipKind Kind, RoleRules Rules, DateOnly Day);

/// <summary>Puerto de lectura de lo que rompería una regla de roles.</summary>
public interface IRelationshipKindImpactReadStore
{
    /// <summary>Relaciones vigentes ese día, o que empiezan después, que dependen de un rol que el tipo perdería con esa regla.</summary>
    Task<ImpactRows> GetAsync(ProposedRules proposed, ImpactWindow window, CancellationToken ct);
}

internal sealed class ChangeRoleRulesCommandValidator : AbstractValidator<ChangeRoleRulesCommand>
{
    public ChangeRoleRulesCommandValidator() => RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
}

internal sealed class ChangeRoleRulesCommandHandler(RelationshipKindWriter writer) : ICommandHandler<ChangeRoleRulesCommand, RelationshipKindWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<RelationshipKindWritten>> Handle(ChangeRoleRulesCommand request, CancellationToken cancellationToken)
    {
        var invalid = RoleLists.Check(request.From, RelationshipEnd.From, isRequired: true) ?? RoleLists.Check(request.To, RelationshipEnd.To, isRequired: true);
        return invalid is null
            ? await writer.ReplaceRulesAsync(request, new RoleRules(RoleLists.Read(request.From)!, RoleLists.Read(request.To)!), cancellationToken).ConfigureAwait(false)
            : Result<RelationshipKindWritten>.Failure(invalid);
    }
}

internal sealed class GetRoleRulesImpactQueryHandler(IRelationshipKindRepository kinds, IRelationshipKindImpactReadStore store, BusinessClock clock)
    : IQueryHandler<GetRoleRulesImpactQuery, RelationshipKindImpactDto>
{
    private const int DefaultLimit = 50;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<RelationshipKindImpactDto>> Handle(GetRoleRulesImpactQuery request, CancellationToken cancellationToken)
    {
        var (from, to) = (RoleLists.Read(request.From), RoleLists.Read(request.To));
        var fingerprint = OpaqueCursor.FingerprintOf(new { request.Code, From = from, To = to });
        var after = request.Cursor is null ? null : OpaqueCursor.Read<ImpactPosition>(request.Cursor, fingerprint);
        if (CheckForm(request, after) is { } invalid)
        {
            return Result<RelationshipKindImpactDto>.Failure(invalid);
        }

        var kind = await kinds.GetAsync(request.Code, cancellationToken).ConfigureAwait(false);
        var failure = kind is null ? Result.Failure(RelationshipKindErrors.NotFound) : ListingRules.CheckLimit(request.Limit);
        if (failure is not null)
        {
            return Result<RelationshipKindImpactDto>.Failure(failure);
        }

        var proposed = new ProposedRules(kind!, new RoleRules(from ?? kind!.Rules.From, to ?? kind!.Rules.To), clock.Today);
        var rows = await store.GetAsync(proposed, new ImpactWindow(request.Limit ?? DefaultLimit, after), cancellationToken).ConfigureAwait(false);
        return Result<RelationshipKindImpactDto>.Success(new RelationshipKindImpactDto(kind!.Code, rows.RelationshipCount, rows.AffectedCount, rows.Items)
        {
            AffectedRelationshipCount = rows.AffectedRelationshipCount,
            OtherTenantsRelationshipCount = rows.OtherTenantsRelationshipCount,
            NextCursor = rows.Last is null ? null : OpaqueCursor.Write(rows.Last, fingerprint),
            HasMore = rows.Last is not null,
        });
    }

    private static Result? CheckForm(GetRoleRulesImpactQuery q, ImpactPosition? after) =>
        RoleLists.Check(q.From, RelationshipEnd.From, isRequired: false)
        ?? RoleLists.Check(q.To, RelationshipEnd.To, isRequired: false)
        ?? (q.Cursor is not null && after is null ? Result.Failure(PartyListErrors.CursorInvalid) : null);
}

/// <summary>Cambia la regla de roles: el tipo existe (404), la versión coincide (412) y las reglas lo permiten (422 y 409). Dato de la plataforma (D-114).</summary>
#pragma warning disable S107 // Dependencias inyectadas: dónde se guarda, quién actúa y cuándo.
internal sealed class RelationshipKindWriter(IRelationshipKindRepository kinds, IUnitOfWork unitOfWork, RequestAudit audit, BusinessClock clock)
#pragma warning restore S107
{
    public async Task<Result<RelationshipKindWritten>> ReplaceRulesAsync(ChangeRoleRulesCommand command, RoleRules rules, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        // Antes de leer el tipo: una relación que se está iniciando depende de la regla que aquí cambia.
        var turn = await kinds.LockRulesAsync(command.Code, ct).ConfigureAwait(false);
        await using (turn.ConfigureAwait(false))
        {
            return await ReplaceRulesAsync(command, (rules, actor.Value), ct).ConfigureAwait(false);
        }
    }

    private async Task<Result<RelationshipKindWritten>> ReplaceRulesAsync(ChangeRoleRulesCommand command, (RoleRules Rules, ActorId Actor) change, CancellationToken ct)
    {
        var kind = await kinds.GetAsync(command.Code, ct).ConfigureAwait(false);
        if (kind is null)
        {
            return Fail(RelationshipKindErrors.NotFound);
        }

        if (kind.Version != command.ExpectedVersion)
        {
            return Fail(ApplicationErrors.VersionMismatch);
        }

        var outcome = kind.ReplaceRules(change.Rules, await kinds.GetFactsAsync(kind, (change.Rules, clock.Today), ct).ConfigureAwait(false), change.Actor);
        if (outcome.IsFailure)
        {
            return Fail(outcome.Error);
        }

        await kinds.UpdateAsync(kind, ct).ConfigureAwait(false);
        audit.Record(new AuditEntry(AuditActions.RelationshipKindRulesChanged, kind.KindId, null, change.Actor.GetValue(), null));
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<RelationshipKindWritten>.Success(new RelationshipKindWritten(kind.Code, kind.Version));
    }

    private static Result<RelationshipKindWritten> Fail(string error) => Result<RelationshipKindWritten>.Failure(error);
}

/// <summary>La lista de roles de un extremo como llega. El fallo dice de qué extremo es: las dos listas comparten reglas.</summary>
internal static class RoleLists
{
    /// <summary>Códigos recortados y en orden; nulo si la lista no llegó.</summary>
    public static IReadOnlyList<string>? Read(IReadOnlyList<string?>? codes) =>
        codes is null ? null : [.. codes.Select(c => (c ?? string.Empty).Trim()).Order(StringComparer.Ordinal)];

    public static Result? Check(IReadOnlyList<string?>? codes, RelationshipEnd end, bool isRequired)
    {
        var list = Read(codes);
        var error = list is null && isRequired
            ? RelationshipKindErrors.Validation.RoleTypeCodesRequired
            : AdmittedRoles.Create(new RoleRules(list ?? [], [])).FirstErrorCode();
        return error is null ? null : Result.Failure(error, [new(ApplicationErrors.FieldDetail, end.Name + "RoleTypeCodes")]);
    }
}

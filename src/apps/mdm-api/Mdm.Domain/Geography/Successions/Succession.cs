using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

namespace Mdm.Domain.Geography.Successions;

/// <summary>Códigos de error de las sucesiones y de la revisión de direcciones (API-MDM-003 §6.1).</summary>
public static class SuccessionErrors
{
    public const string NotFound = "geo.succession.not_found";
    public const string ParticipantsInvalid = "geo.succession.participants_invalid";
    public const string PendingReview = "geo.succession.pending_review";
    public const string SuccessorNotActive = "geo.succession.successor_not_active";
    public const string AlreadyDecided = "geo.succession.already_decided";
    public const string SameActor = "geo.succession.same_actor";
    public const string ParticipantNotFound = "geo.succession.participant_not_found";
    public const string ParticipantNotFailed = "geo.succession.participant_not_failed";

    /// <summary>Se decide sobre las direcciones cuando la sucesión ya se aprobó.</summary>
    public const string NotApproved = "geo.succession.not_approved";

    public const string ParentNotFound = "geo.place.parent_not_found";
    public const string ParentLevelInvalid = "geo.place.parent_level_invalid";
    public const string ParentInactive = "geo.place.parent_inactive";
    public const string HasChildren = "geo.place.has_children";
    public const string SchemeUnknown = "geo.scheme.unknown";
    public const string CodeInvalidFormat = "geo.code.invalid_format";
    public const string CodeHierarchyMismatch = "geo.code.hierarchy_mismatch";
    public const string CodeDuplicate = "geo.code.duplicate";

    public const string ReviewNotFound = "geo.address_review.not_found";
    public const string TargetInvalid = "geo.address_review.target_invalid";
    public const string AlreadyResolved = "geo.address_review.already_resolved";

    // De forma (400).
    public const string TypeInvalid = "validation.succession_type_invalid";
    public const string LegalActInvalid = "validation.legal_act_invalid";
    public const string EffectiveOnRequired = "validation.effective_on_required";
    public const string NoteTooLong = "validation.note_too_long";
    public const string ParticipantsCountInvalid = "validation.participants_count_invalid";
    public const string RoleInvalid = "validation.participant_role_invalid";
    public const string ReviewStatusInvalid = "validation.review_status_invalid";
    public const string DecisionInvalid = "validation.address_decision_invalid";
}

/// <summary>Un código nuevo, en su esquema y ya normalizado.</summary>
public sealed record SuccessionCode(string SchemeCode, string Value);

/// <summary>Un lugar que participa y qué le pasa.</summary>
public sealed record SuccessionParticipant(Guid Id, Guid PlaceId, ParticipantRole Role)
{
    /// <summary>Solo en un predecesor: si sigue existiendo después.</summary>
    public bool? Continues { get; init; }

    /// <summary>Solo en <c>Reassignment</c>.</summary>
    public Guid? NewParentId { get; init; }

    /// <summary>Solo en <c>Recoding</c>.</summary>
    public SuccessionCode? NewCode { get; init; }

    /// <summary>Solo en <c>Rename</c>.</summary>
    public string? NewOfficialName { get; init; }

    public DateTimeOffset? AppliedAt { get; init; }

    public int Attempts { get; init; }

    /// <summary>Con valor, la aplicación ya no lo reintenta sola.</summary>
    public DateTimeOffset? FailedAt { get; init; }

    public string? FailureReason { get; init; }

    /// <summary>¿Es uno de los lugares que quedan? El que absorbe o conserva su nombre es predecesor y también resultado.</summary>
    public bool IsResult => Role == ParticipantRole.Successor || Continues == true;
}

/// <summary>Quién aprobó o rechazó, cuándo y por qué.</summary>
public sealed record SuccessionDecision(string DecidedBy, DateTimeOffset DecidedAt, string? Reason);

/// <summary>Lo guardado de una sucesión.</summary>
public sealed record SuccessionState(Guid Id, SuccessionType Type, SuccessionStatus Status, long Version)
{
    public required string LegalAct { get; init; }

    public DateOnly EffectiveOn { get; init; }

    public string? Note { get; init; }

    public DateTimeOffset ProposedAt { get; init; }

    public required string ProposedBy { get; init; }

    public SuccessionDecision? Decision { get; init; }

    public IReadOnlyList<SuccessionParticipant> Participants { get; init; } = [];
}

/// <summary>
/// Un cambio del territorio por ley: unos lugares dejan paso a otros, o uno cambia de nombre, de código o de padre. Una persona lo propone y
/// otra lo aprueba (D-048). Aprobarlo no cambia ningún lugar ni ninguna dirección: los lugares cambian desde la fecha de efecto, uno por
/// uno, y cada dirección la decide su dueño.
/// </summary>
public sealed class Succession : AggregateRoot<Succession, SuccessionProps>
{
    /// <summary>Intentos antes de dejar un lugar en fallo.</summary>
    public const int MaxAttempts = 5;

    public const int MaxParticipants = 50;

    /// <summary>Se decide una sola vez y se aplica solo lo aprobado.</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [SuccessionStatus.Proposed] = [SuccessionStatus.Approved, SuccessionStatus.Rejected],
        [SuccessionStatus.Approved] = [SuccessionStatus.Applied],
        [SuccessionStatus.Applied] = [],
        [SuccessionStatus.Rejected] = [],
    };

    private Succession(SuccessionState state, long persistedVersion)
        : base(SuccessionProps.From(state))
    {
        SetId(state.Id.ToString());
        Version = state.Version;
        PersistedVersion = persistedVersion;
        DefineValidTransitions(Transitions);
    }

    /// <summary>Lo que se guarda.</summary>
    public SuccessionState State => new(Props.Id, Props.Type, Props.Status, Version)
    {
        LegalAct = Props.LegalAct.GetValue(),
        EffectiveOn = Props.EffectiveOn,
        Note = Props.Note?.GetValue(),
        ProposedAt = Props.ProposedAt,
        ProposedBy = Props.ProposedBy.GetValue(),
        Decision = Props.Verdict?.GetValue(),
        Participants = Participants,
    };

    public Guid SuccessionId => Props.Id;

    public SuccessionStatus Status => Props.Status;

    private IReadOnlyList<SuccessionParticipant> Participants => Props.Participants.GetValue();

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>La versión con la que se leyó; cero si es nueva.</summary>
    public long PersistedVersion { get; }

    /// <summary>
    /// Los lugares cuyas direcciones hay que revisar: los que dejan de existir o ceden territorio. El que absorbe a otros solo gana, y un
    /// cambio de nombre, código o padre no toca las direcciones, que apuntan al lugar.
    /// </summary>
    public IReadOnlyList<Guid> AffectedPlaceIds => [.. Participants
        .Where(p => p.Role == ParticipantRole.Predecessor && !(Props.Type == SuccessionType.Merge && p.Continues == true))
        .Select(p => p.PlaceId)];

    /// <summary>A dónde puede ir una dirección afectada.</summary>
    public IReadOnlyList<Guid> ResultPlaceIds => [.. Participants.Where(p => p.IsResult).Select(p => p.PlaceId)];

    public static Succession Load(SuccessionState state)
    {
        ArgumentNullException.ThrowIfNull(state);
        return new Succession(state, state.Version);
    }

    /// <summary>Propone. No cambia ningún lugar. Primero la forma de los datos; después, si casan con el tipo y los lugares lo admiten.</summary>
    public static Result<Succession> Propose(SuccessionState draft, SuccessionFacts facts)
    {
        ArgumentNullException.ThrowIfNull(draft);
        ArgumentNullException.ThrowIfNull(facts);
        var succession = new Succession(draft with { Status = SuccessionStatus.Proposed, Version = 1 }, 0);
        if (!succession.IsValid())
        {
            return Result<Succession>.Failure(succession.BrokenRules.FirstErrorCode());
        }

        var error = SuccessionRules.CheckShape(draft) ?? SuccessionRules.CheckPlaces(draft, facts);
        return error is null ? Result<Succession>.Success(succession) : Result<Succession>.Failure(error);
    }

    /// <summary>Aprueba, si los lugares siguen admitiéndolo.</summary>
    public Result Approve(SuccessionDecision decision, SuccessionFacts facts)
    {
        ArgumentNullException.ThrowIfNull(decision);
        ArgumentNullException.ThrowIfNull(facts);
        var verdict = SuccessionVerdict.Create(decision);
        var error = verdict.FirstErrorCode() ?? CheckDecider(decision, SuccessionStatus.Approved) ?? SuccessionRules.CheckSuccessorsActive(State, facts) ?? SuccessionRules.CheckPlaces(State, facts);
        if (error is not null)
        {
            return Result.Failure(error);
        }

        Change(Props with { Status = SuccessionStatus.Approved, Verdict = verdict });
        return Result.Success();
    }

    /// <summary>Rechaza, siempre con motivo.</summary>
    public Result Reject(SuccessionDecision decision)
    {
        ArgumentNullException.ThrowIfNull(decision);
        var verdict = SuccessionVerdict.Create(decision);
        if ((verdict.FirstErrorCode() ?? ReviewForm.CheckGiven(decision.Reason) ?? CheckDecider(decision, SuccessionStatus.Rejected)) is { } error)
        {
            return Result.Failure(error);
        }

        Change(Props with { Status = SuccessionStatus.Rejected, Verdict = verdict });
        return Result.Success();
    }

    /// <summary>¿Admite este lugar su cambio ahora? Se comprueba otra vez al aplicarlo: pudo cambiar desde que se aprobó.</summary>
    public string? CheckApply(SuccessionParticipant participant, SuccessionFacts facts)
    {
        ArgumentNullException.ThrowIfNull(participant);
        ArgumentNullException.ThrowIfNull(facts);
        return SuccessionRules.CheckParticipant(State, participant, facts);
    }

    /// <summary>El lugar ya cambió. Con el último, la sucesión queda aplicada.</summary>
    public void MarkApplied(Guid participantId, DateTimeOffset at)
    {
        // Quien aplica solo toma sucesiones aprobadas: otra cosa es un error de programación.
        if (!CanTransitionTo(Status, SuccessionStatus.Applied))
        {
            throw new InvalidOperationException($"Una sucesión en {Status.Name} no se aplica.");
        }

        Update(participantId, p => p with { AppliedAt = at, FailureReason = null });
        if (Participants.All(p => p.AppliedAt is not null))
        {
            SetProps(Props with { Status = SuccessionStatus.Applied });
        }
    }

    /// <summary>
    /// El lugar no se pudo cambiar. <paramref name="isFinal"/>: repetirlo daría lo mismo; si no, se deja de intentar al llegar al tope.
    /// </summary>
    public void MarkFailed(Guid participantId, (string Reason, bool IsFinal) failure, DateTimeOffset at) => Update(
        participantId,
        p => p with
        {
            Attempts = p.Attempts + 1,
            FailureReason = failure.Reason,
            FailedAt = failure.IsFinal || p.Attempts + 1 >= MaxAttempts ? at : null,
        });

    /// <summary>Devuelve a la aplicación un lugar en fallo.</summary>
    public Result Retry(Guid participantId)
    {
        var participant = Participants.FirstOrDefault(p => p.Id == participantId);
        if (participant?.FailedAt is null)
        {
            return Result.Failure(participant is null ? SuccessionErrors.ParticipantNotFound : SuccessionErrors.ParticipantNotFailed);
        }

        Update(participantId, p => p with { Attempts = 0, FailedAt = null, FailureReason = null });
        return Result.Success();
    }

    /// <summary>¿Vale esta decisión sobre una dirección? No cambia la sucesión: la decisión es del tenant dueño de la dirección.</summary>
    public string? CheckReview(AddressReviewDecision decision, Guid? targetPlaceId)
    {
        if (Status != SuccessionStatus.Approved && Status != SuccessionStatus.Applied)
        {
            return SuccessionErrors.NotApproved;
        }

        var isValid = decision == AddressReviewDecision.Reassign ? targetPlaceId is { } target && ResultPlaceIds.Contains(target) : targetPlaceId is null;
        return isValid ? null : SuccessionErrors.TargetInvalid;
    }

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new SuccessionValidator(this));
    }

    private string? CheckDecider(SuccessionDecision decision, SuccessionStatus target)
    {
        if (!CanTransitionTo(Status, target))
        {
            return SuccessionErrors.AlreadyDecided;
        }

        return ActorId.Create(decision.DecidedBy).GetValue() == Props.ProposedBy.GetValue() ? SuccessionErrors.SameActor : null;
    }

    private void Update(Guid participantId, Func<SuccessionParticipant, SuccessionParticipant> change) =>
        Change(Props with { Participants = SuccessionParticipants.Create([.. Participants.Select(p => p.Id == participantId ? change(p) : p)]) });

    private void Change(SuccessionProps next)
    {
        SetProps(next);
        Version++;
        TrackingState.MarkAsDirty();
    }
}

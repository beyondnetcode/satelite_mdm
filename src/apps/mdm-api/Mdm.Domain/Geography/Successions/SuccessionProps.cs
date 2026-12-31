namespace Mdm.Domain.Geography.Successions;

/// <summary>Estado de la sucesión, inmutable: cada cambio produce una copia. Lo propuesto no cambia; sí la decisión y el avance de cada lugar.</summary>
public sealed record SuccessionProps : IProps
{
    public required Guid Id { get; init; }

    public required SuccessionType Type { get; init; }

    public required SuccessionStatus Status { get; init; }

    public required LegalAct LegalAct { get; init; }

    public required DateOnly EffectiveOn { get; init; }

    public SuccessionNote? Note { get; init; }

    public required DateTimeOffset ProposedAt { get; init; }

    public required ActorId ProposedBy { get; init; }

    public SuccessionVerdict? Verdict { get; init; }

    public required SuccessionParticipants Participants { get; init; }

    object ICloneable.Clone() => this with { };

    internal static SuccessionProps From(SuccessionState state) => new()
    {
        Id = state.Id,
        Type = state.Type,
        Status = state.Status,
        LegalAct = LegalAct.Create(state.LegalAct),
        EffectiveOn = state.EffectiveOn,
        Note = SuccessionNote.CreateOptional(state.Note),
        ProposedAt = state.ProposedAt,
        ProposedBy = ActorId.Create(state.ProposedBy),
        Verdict = state.Decision is { } decision ? SuccessionVerdict.Create(decision) : null,
        Participants = SuccessionParticipants.Create(state.Participants),
    };
}

namespace Mdm.Domain.Parties;

/// <summary>Foto persistida de una Party con todas sus partes.</summary>
public sealed record PartySnapshot(Guid Id, PartyType Type, string Code, PartyNames Names, PartyStatus Status)
{
    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }

    public IReadOnlyList<PartyIdentifier> Identifiers { get; init; } = [];

    public IReadOnlyList<PartyRole> Roles { get; init; } = [];

    public IReadOnlyList<PartyClassification> Classifications { get; init; } = [];

    public IReadOnlyList<Establishment> Establishments { get; init; } = [];
}

/// <summary>Estado propio de la Party. Tipo y código no cambian nunca (<c>INV-PTY-01</c>, <c>INV-PTY-07</c>).</summary>
public sealed class PartyProps : IProps
{
    internal PartyProps(PartyType type, Code code, AuditValueObject audit)
    {
        Type = type;
        Code = code;
        Audit = audit;
    }

    public PartyType Type { get; }

    public Code Code { get; }

    public AuditValueObject Audit { get; }

    public required PartyNames Names { get; init; }

    public required PartyStatus Status { get; init; }

    internal PartyProps With(PartyNames names) => new(Type, Code, Audit) { Names = names, Status = Status };

    internal PartyProps With(PartyStatus status) => new(Type, Code, Audit) { Names = Names, Status = status };

    public object Clone() => MemberwiseClone();
}

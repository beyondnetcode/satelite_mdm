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

    public IReadOnlyList<BusinessUnitAssignment> BusinessUnits { get; init; } = [];

    public IReadOnlyList<FillingSite> FillingSites { get; init; } = [];
}

/// <summary>
/// Estado propio de la Party, inmutable: cada cambio produce una copia. Tipo y código no cambian nunca (<c>INV-PTY-01</c>, <c>INV-PTY-07</c>).
/// La identidad y los identificadores van aquí porque la shell valida al construir, antes de que la raíz asigne nada propio.
/// </summary>
public sealed record PartyProps : IProps
{
    public required Guid Id { get; init; }

    public required PartyType Type { get; init; }

    public required Code Code { get; init; }

    public required PartyName Name { get; init; }

    public required PartyStatus Status { get; init; }

    public required AuditValueObject Audit { get; init; }

    public required IReadOnlyList<PartyIdentifier> Identifiers { get; init; }

    object ICloneable.Clone() => this with { };

    internal static PartyProps From(PartySnapshot snapshot) => new()
    {
        Id = snapshot.Id,
        Type = snapshot.Type,
        Code = Code.Create(snapshot.Code),
        Name = PartyName.Create(snapshot.Names),
        Status = snapshot.Status,
        Audit = AuditValueObject.Load(snapshot.Audit),
        Identifiers = [.. snapshot.Identifiers],
    };
}

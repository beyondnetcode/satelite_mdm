using Mdm.Domain.Parties;

namespace Mdm.Domain.PartyRelationships;

/// <summary>Active → Ended (terminal). Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class RelationshipStatus : DomainEnumeration
{
    public static readonly RelationshipStatus Active = new(1, nameof(Active));
    public static readonly RelationshipStatus Ended = new(2, nameof(Ended));

    private RelationshipStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Quién se relaciona con quién, cómo y desde cuándo.</summary>
public sealed record RelationshipTerms(Guid FromPartyId, Guid ToPartyId, string KindCode, Validity Validity);

/// <summary>Lo que la relación necesita saber del socio de un extremo.</summary>
public sealed record RelatedParty(Guid Id, PartyStatus Status, IReadOnlyList<PartyRole> Roles);

/// <summary>Lo que solo la base sabe al empezar una relación. Un socio o un tipo nulos no existen.</summary>
public sealed record RelationshipFacts(RelationshipKind? Kind, RelatedParty? From, RelatedParty? To)
{
    /// <summary>Por relaciones del mismo tipo, del destino se llega ya al origen.</summary>
    public bool ClosesCycle { get; init; }

    /// <summary>Hay otra activa del mismo tipo, entre los mismos y en el mismo sentido, que comparte algún día.</summary>
    public bool Overlaps { get; init; }
}

/// <summary>Foto persistida de una relación.</summary>
public sealed record PartyRelationshipSnapshot(Guid Id, RelationshipTerms Terms, RelationshipStatus Status)
{
    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }
}

/// <summary>Estado de la relación, inmutable: cada cambio produce una copia. Solo cambian su estado y su «hasta».</summary>
public sealed record PartyRelationshipProps : IProps
{
    public required Guid Id { get; init; }

    public required RelationshipTerms Terms { get; init; }

    public required RelationshipStatus Status { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };
}

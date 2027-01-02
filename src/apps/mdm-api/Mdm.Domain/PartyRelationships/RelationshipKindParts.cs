namespace Mdm.Domain.PartyRelationships;

/// <summary>Extremo de una relación. Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class RelationshipEnd : DomainEnumeration
{
    public static readonly RelationshipEnd From = new(1, "from");
    public static readonly RelationshipEnd To = new(2, "to");

    private RelationshipEnd(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Roles de los que cada extremo debe tener alguno vigente; una lista vacía admite a cualquier socio.</summary>
public sealed record RoleRules(IReadOnlyList<string> From, IReadOnlyList<string> To)
{
    public const int MaxCodes = 50;

    public IReadOnlyList<string> Of(RelationshipEnd end) => end == RelationshipEnd.From ? From : To;
}

/// <summary>Cómo se llama el tipo y el papel de cada extremo.</summary>
public sealed record KindLabels(string Name, string From, string To);

/// <summary>Lo que solo la base sabe al cambiar la regla: los tipos de rol, por si están activos, y si alguna relación vigente o por empezar depende de un rol que sale.</summary>
public sealed record RoleRuleFacts(IReadOnlyDictionary<string, bool> RoleTypes, bool IsInUse);

/// <summary>Foto persistida de un tipo de relación.</summary>
public sealed record RelationshipKindSnapshot(Guid Id, string Code, KindLabels Labels, bool IsActive)
{
    public required RoleRules Rules { get; init; }

    /// <summary>El origen no puede quedar sin regla. Lo fija la carga inicial.</summary>
    public bool FromRoleRequired { get; init; }

    public bool ToRoleRequired { get; init; }

    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }
}

/// <summary>Estado del tipo, inmutable: cada cambio produce una copia. De momento solo cambia su regla de roles.</summary>
public sealed record RelationshipKindProps : IProps
{
    public required RelationshipKindSnapshot Kind { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };
}

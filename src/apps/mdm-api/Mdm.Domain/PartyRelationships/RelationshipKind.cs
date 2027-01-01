namespace Mdm.Domain.PartyRelationships;

/// <summary>
/// Un tipo de relación entre socios (matriz de, agente de…) y los roles que pide a cada extremo (C-04 y C-24 de API-MDM-002, D-114). Dato de la
/// plataforma: hay un catálogo para toda la suite (D-069). Cambiar la regla solo cuenta para las relaciones nuevas.
/// </summary>
public sealed class RelationshipKind : AggregateRoot<RelationshipKind, RelationshipKindProps>
{
    /// <summary>En estos, un socio no puede quedar por encima de sí mismo.</summary>
    private static readonly HashSet<string> Hierarchical = ["PARENT_OF", "GROUP_MEMBER_OF"];

    private RelationshipKind(RelationshipKindSnapshot snapshot)
        : base(new RelationshipKindProps { Kind = snapshot, Audit = AuditValueObject.Load(snapshot.Audit) })
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
    }

    public Guid KindId => Props.Kind.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public string Code => Props.Kind.Code;

    public bool IsActive => Props.Kind.IsActive;

    public RoleRules Rules => Props.Kind.Rules;

    public bool IsHierarchical => Hierarchical.Contains(Code);

    public AuditValueObject Audit => Props.Audit;

    public static RelationshipKind Load(RelationshipKindSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new RelationshipKind(snapshot);
    }

    /// <summary>Sustituye los roles admitidos de los dos extremos, también con el tipo desactivado.</summary>
    public Result ReplaceRules(RoleRules rules, RoleRuleFacts facts, ActorId updatedBy)
    {
        ArgumentNullException.ThrowIfNull(rules);
        ArgumentNullException.ThrowIfNull(facts);
        var admitted = AdmittedRoles.Create(rules);
        if ((updatedBy.FirstErrorCode() ?? admitted.FirstErrorCode() ?? CheckRules(rules, facts)) is { } error)
        {
            return Result.Failure(error);
        }

        SetProps(Props with { Kind = Props.Kind with { Rules = rules } });
        Version++;
        Props.Audit.Update(updatedBy.GetValue());
        TrackingState.MarkAsDirty();
        return Result.Success();
    }

    private string? CheckRules(RoleRules rules, RoleRuleFacts facts)
    {
        if (rules.From.Concat(rules.To).Any(code => !facts.RoleTypes.ContainsKey(code)))
        {
            return RelationshipKindErrors.RoleTypeUnknown;
        }

        if ((Props.Kind.FromRoleRequired && rules.From.Count == 0) || (Props.Kind.ToRoleRequired && rules.To.Count == 0))
        {
            return RelationshipKindErrors.EndRuleRequired;
        }

        // Uno que ya estaba se conserva aunque se haya desactivado después.
        var added = rules.From.Except(Rules.From).Concat(rules.To.Except(Rules.To));
        if (added.Any(code => !facts.RoleTypes[code]))
        {
            return RelationshipKindErrors.RoleTypeInactive;
        }

        return facts.IsInUse ? RelationshipKindErrors.RoleInUse : null;
    }
}

using Mdm.Domain.Parties;

namespace Mdm.Domain.PartyRelationships;

/// <summary>
/// Relación con vigencia entre dos socios del tenant (R-01 a R-04 de API-MDM-002, D-114). Es su propia raíz: empezarla o terminarla no cambia la
/// versión de ninguno de los dos. Anulada antes de empezar, su «hasta» es el día anterior a su «desde»: no ocupa ningún día (D-141).
/// </summary>
public sealed class PartyRelationship : AggregateRoot<PartyRelationship, PartyRelationshipProps>
{
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [RelationshipStatus.Active] = [RelationshipStatus.Ended],
        [RelationshipStatus.Ended] = [],
    };

    private static readonly TextRule KindRule = new(
        "Kind", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.KindCodeRequired, PartyErrors.Validation.KindCodeTooLong);

    private PartyRelationship(PartyRelationshipSnapshot snapshot)
        : base(new PartyRelationshipProps
        {
            Id = snapshot.Id,
            Terms = snapshot.Terms,
            Status = snapshot.Status,
            Audit = AuditValueObject.Load(snapshot.Audit),
        })
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        DefineValidTransitions(Transitions);
    }

    public Guid RelationshipId => Props.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public RelationshipTerms Terms => Props.Terms;

    public RelationshipStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public static PartyRelationship Load(PartyRelationshipSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new PartyRelationship(snapshot);
    }

    /// <summary>Empieza una relación, en la versión 1. Cada extremo cumple la regla de roles del tipo el día en que empieza.</summary>
    public static Result<PartyRelationship> Start(RelationshipTerms terms, RelationshipFacts facts, ActorId createdBy)
    {
        ArgumentNullException.ThrowIfNull(terms);
        ArgumentNullException.ThrowIfNull(facts);
        if (createdBy.FirstErrorCode() is { } actorError)
        {
            return Result<PartyRelationship>.Failure(actorError);
        }

        var relationship = new PartyRelationship(new PartyRelationshipSnapshot(Guid.NewGuid(), terms, RelationshipStatus.Active)
        {
            Audit = AuditValueObject.Create(createdBy.GetValue()).GetValue(),
            Version = 1,
        });
        var error = relationship.IsValid() ? CheckReferences(facts) : relationship.BrokenRules.FirstErrorCode();
        if (error is not null)
        {
            return Result<PartyRelationship>.Failure(error);
        }

        var roles = CheckRoles(terms, facts);
        if (roles.IsFailure)
        {
            return Result<PartyRelationship>.Failure(roles);
        }

        error = CheckState(facts);
        return error is null ? Result<PartyRelationship>.Success(relationship) : Result<PartyRelationship>.Failure(error);
    }

    /// <summary>400: los dos socios y el tipo están informados y las fechas van en orden.</summary>
    public static string? CheckForm(RelationshipTerms terms)
    {
        ArgumentNullException.ThrowIfNull(terms);
        if (terms.FromPartyId == Guid.Empty || terms.ToPartyId == Guid.Empty)
        {
            return DomainErrors.Validation.IdRequired;
        }

        return KindRule.Check(terms.KindCode) ?? ValidityPeriod.Create(terms.Validity).FirstErrorCode();
    }

    /// <summary>400: no termina antes de empezar. La que aún no empezó admite además el día anterior a su «desde», que la anula.</summary>
    public string? CheckEndDate(DateOnly? validTo, DateOnly today) =>
        validTo < Terms.Validity.From && !(Terms.Validity.From > today && validTo == Terms.Validity.From.AddDays(-1))
            ? PartyErrors.Validation.ValidToBeforeValidFrom
            : null;

    /// <summary>La termina en esa fecha; sin ella, hoy o, si aún no empezó, la anula. Es terminal: para retomarla se empieza otra.</summary>
    public Result End(DateOnly? validTo, DateOnly today, ActorId updatedBy)
    {
        var validity = Terms.Validity with { To = validTo ?? DefaultEnd(today) };
        var error = updatedBy.FirstErrorCode()
            ?? CheckEndDate(validTo, today)
            ?? (CanTransitionTo(Status, RelationshipStatus.Ended) ? null : PartyRelationshipErrors.AlreadyEnded);
        if (error is not null)
        {
            return Result.Failure(error);
        }

        SetProps(Props with { Status = RelationshipStatus.Ended, Terms = Terms with { Validity = validity } });
        Version++;
        Props.Audit.Update(updatedBy.GetValue());
        TrackingState.MarkAsDirty();
        return Result.Success();
    }

    private DateOnly DefaultEnd(DateOnly today) => Terms.Validity.From > today ? Terms.Validity.From.AddDays(-1) : today;

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new PartyRelationshipValidator(this));
    }

    /// <summary>422: el tipo y los dos socios existen, y nadie queda por encima de sí mismo.</summary>
    private static string? CheckReferences(RelationshipFacts facts)
    {
        if (facts.Kind is not { IsActive: true })
        {
            return PartyRelationshipErrors.KindUnknown;
        }

        if (facts.From is null || facts.To is null)
        {
            return PartyRelationshipErrors.PartyNotFound;
        }

        return facts.Kind.IsHierarchical && facts.ClosesCycle ? PartyRelationshipErrors.Cycle : null;
    }

    /// <summary>422: la regla del tipo, primero en el origen. El fallo dice qué extremo y qué roles valdrían.</summary>
    private static Result CheckRoles(RelationshipTerms terms, RelationshipFacts facts)
    {
        foreach (var (end, party) in new[] { (RelationshipEnd.From, facts.From!), (RelationshipEnd.To, facts.To!) })
        {
            var required = facts.Kind!.Rules.Of(end);
            var admitted = party.Roles.Where(r => required.Contains(r.RoleTypeCode)).ToList();
            if (required.Count == 0 || admitted.Exists(r => r.IsCurrent(terms.Validity.From)))
            {
                continue;
            }

            return Result.Failure(
                admitted.Count == 0 ? PartyRelationshipErrors.RoleRequired : PartyRelationshipErrors.RoleNotCurrent,
                [
                    new("end", end.Name),
                    new("partyId", party.Id),
                    new("kindCode", terms.KindCode),
                    new("requiredRoleTypeCodes", required),
                ]);
        }

        return Result.Success();
    }

    /// <summary>409: ni archivados ni fusionados (<c>INV-PTY-11</c>), y sin otra igual en esas fechas (<c>INV-PTY-12</c>). Uno suspendido sí vale.</summary>
    private static string? CheckState(RelationshipFacts facts)
    {
        if (IsClosed(facts.From!) || IsClosed(facts.To!))
        {
            return PartyRelationshipErrors.PartyNotActive;
        }

        return facts.Overlaps ? PartyRelationshipErrors.Overlap : null;
    }

    private static bool IsClosed(RelatedParty party) => party.Status == PartyStatus.Archived || party.Status == PartyStatus.Merged;
}

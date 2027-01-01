using Mdm.Domain.ExternalSystems;
using Reasons = Mdm.Domain.ExternalSystems.ExternalReferenceErrors;

namespace Mdm.Domain.ExternalReferences;

/// <summary>
/// El código con que otro sistema conoce un socio, una sede, un rol o un servicio (X-01 a X-04 de API-MDM-002, S-22 a S-24 de API-MDM-004,
/// D-118). Es su propia raíz: vincular o desvincular no cambia la versión del objeto. Nada se borra y una clave no se reutiliza.
/// </summary>
public sealed class ExternalReference : AggregateRoot<ExternalReference, ExternalReferenceProps>
{
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [SyncStatus.Linked] = [SyncStatus.PendingSync, SyncStatus.SyncFailed, SyncStatus.Unlinked],
        [SyncStatus.PendingSync] = [SyncStatus.Linked, SyncStatus.SyncFailed, SyncStatus.Unlinked],
        [SyncStatus.SyncFailed] = [SyncStatus.Linked, SyncStatus.PendingSync, SyncStatus.Unlinked],
        [SyncStatus.Unlinked] = [],
    };

    private static readonly TextRule SystemRule = new(
        "systemCode", TextRule.CatalogCodeMaxLength, Reasons.Validation.SystemCodeRequired, Reasons.Validation.SystemCodeTooLong);

    private static readonly TextRule TypeRule = new(
        "externalObjectType", TextRule.CatalogCodeMaxLength, Reasons.Validation.ExternalObjectTypeRequired, Reasons.Validation.ExternalObjectTypeTooLong);

    private static readonly TextRule KeyRule = new(
        "externalKey", ExternalKey.MaxKeyLength, Reasons.Validation.ExternalKeyRequired, Reasons.Validation.ExternalKeyTooLong);

    private ExternalReference(ExternalReferenceSnapshot snapshot)
        : base(new ExternalReferenceProps
        {
            Id = snapshot.Id,
            Key = snapshot.Key,
            Target = snapshot.Target,
            PartyId = snapshot.PartyId,
            Status = snapshot.Status,
            Audit = AuditValueObject.Load(snapshot.Audit),
        })
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        DefineValidTransitions(Transitions);
    }

    public Guid ReferenceId => Props.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public ExternalKey Key => Props.Key;

    public ReferenceTarget Target => Props.Target;

    /// <summary>El socio vinculado, o el dueño de la sede o del rol; nulo en un servicio.</summary>
    public Guid? PartyId => Props.PartyId;

    public SyncStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public static ExternalReference Load(ExternalReferenceSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new ExternalReference(snapshot);
    }

    /// <summary>Vincula, en la versión 1: la clave casa con el catálogo (422), el objeto existe (422) y sigue abierto, y la clave está libre (409).</summary>
#pragma warning disable S107 // La clave, lo que se vincula, lo que la base sabe y quién actúa.
    public static Result<ExternalReference> Link(ExternalKey key, ReferenceTarget target, ReferenceFacts facts, ActorId createdBy)
#pragma warning restore S107
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(target);
        ArgumentNullException.ThrowIfNull(facts);
        if (createdBy.FirstErrorCode() is { } actorError)
        {
            return Result<ExternalReference>.Failure(actorError);
        }

        var reference = new ExternalReference(new ExternalReferenceSnapshot(Guid.NewGuid(), key, target, SyncStatus.Linked)
        {
            PartyId = facts.Target?.PartyId,
            Audit = AuditValueObject.Create(createdBy.GetValue()).GetValue(),
            Version = 1,
        });
        var error = reference.IsValid()
            ? CheckCatalog(key, target.Kind, facts.System) ?? CheckTarget(facts)
            : reference.BrokenRules.FirstErrorCode();
        return error is null ? Result<ExternalReference>.Success(reference) : Result<ExternalReference>.Failure(error);
    }

    /// <summary>400: la clave está completa y dentro de su longitud, y se dice qué se vincula.</summary>
    public static FieldError? CheckForm(ExternalKey key, ReferenceTarget target)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(target);
        return Check(SystemRule, key.SystemCode)
            ?? (key.SystemInstance?.Length > TextRule.CatalogCodeMaxLength ? new FieldError(Reasons.Validation.SystemInstanceTooLong, "systemInstance") : null)
            ?? Check(TypeRule, key.ObjectType)
            ?? Check(KeyRule, key.Key)
            ?? (target.Kind == ExternalObjectKinds.None ? new FieldError(Reasons.Validation.MdmObjectTypeInvalid, "mdmObjectType") : null)
            ?? (target.Id == Guid.Empty ? new FieldError(DomainErrors.Validation.IdRequired, "mdmObjectId") : null);
    }

    /// <summary>Terminal: para volver a vincular el objeto hace falta otra clave.</summary>
    public Result Unlink(ActorId updatedBy)
    {
        var error = updatedBy.FirstErrorCode() ?? (CanTransitionTo(Status, SyncStatus.Unlinked) ? null : Reasons.AlreadyUnlinked);
        if (error is not null)
        {
            return Result.Failure(error);
        }

        SetProps(Props with { Status = SyncStatus.Unlinked });
        Version++;
        Props.Audit.Update(updatedBy.GetValue());
        TrackingState.MarkAsDirty();
        return Result.Success();
    }

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new ExternalReferenceValidator(this));
    }

    private static FieldError? Check(TextRule rule, string value) => rule.Check(value) is { } code ? new FieldError(code, rule.PropertyName) : null;

    /// <summary>El sistema, su instancia y su tipo de objeto, en ese orden.</summary>
    private static string? CheckCatalog(ExternalKey key, ExternalObjectKinds kind, ExternalSystem? system) =>
        ExternalSystemState.CheckReference(system is null ? null : new ExternalSystemState(system.Status == ExternalSystemStatus.Active, system.Data.AcceptsReferences))
        ?? CheckInstance(key.SystemInstance, system!.Data.Instances)
        ?? CheckObjectType(system.Data.ObjectTypes.FirstOrDefault(t => t.Code == key.ObjectType), kind);

    private static string? CheckInstance(string? code, IReadOnlyList<ExternalSystemInstance> declared)
    {
        if (code is null)
        {
            return declared.Count == 0 ? null : Reasons.InstanceRequired;
        }

        return declared.FirstOrDefault(i => i.Code == code) switch
        {
            null => Reasons.InstanceUnknown,
            { IsActive: false } => Reasons.InstanceInactive,
            _ => null,
        };
    }

    private static string? CheckObjectType(ExternalSystemObjectType? type, ExternalObjectKinds kind)
    {
        if (type is null)
        {
            return Reasons.ObjectTypeUnknown;
        }

        if (!type.IsActive)
        {
            return Reasons.ObjectTypeInactive;
        }

        return type.AppliesTo.HasFlag(kind) ? null : Reasons.ObjectTypeNotApplicable;
    }

    private static string? CheckTarget(ReferenceFacts facts)
    {
        if (facts.Target is null)
        {
            return Reasons.TargetNotFound;
        }

        if (!facts.Target.IsOpen)
        {
            return Reasons.TargetNotActive;
        }

        return facts.KeyTaken ? Reasons.KeyDuplicate : null;
    }
}

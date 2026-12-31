namespace Mdm.Domain.ExternalSystems;

/// <summary>
/// Un sistema de fuera de MDM que da códigos propios a lo que MDM guarda (API-MDM-002 §3.7): el ERP del grupo, el de un cliente. Es del
/// tenant (D-106). Su versión cubre también sus instancias y sus tipos de objeto.
///
/// <para><b>Nada se borra.</b> El código no cambia ni se reutiliza, y las instancias y los tipos se desactivan sin quitarse, porque hay
/// referencias guardadas que los nombran.</para>
/// </summary>
public sealed class ExternalSystem : AggregateRoot<ExternalSystem, ExternalSystemProps>
{
    /// <summary>Reversible. Quedarse en el mismo estado no es una transición.</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [ExternalSystemStatus.Active] = [ExternalSystemStatus.Inactive],
        [ExternalSystemStatus.Inactive] = [ExternalSystemStatus.Active],
    };

    private ExternalSystem(ExternalSystemSnapshot snapshot)
        : base(ExternalSystemProps.From(snapshot))
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        DefineValidTransitions(Transitions);
    }

    public Guid ExternalSystemId => Props.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public SystemCode Code => Props.Code;

    public ExternalSystemData Data => Props.Details.GetValue();

    public ExternalSystemStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public static ExternalSystem Load(ExternalSystemSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new ExternalSystem(snapshot);
    }

    /// <summary>Alta: nace activo, en la versión 1. Que el código esté libre lo comprueba quien lo guarda, después de estas reglas.</summary>
    public static Result<ExternalSystem> Register(SystemCode code, ExternalSystemData data, ActorId createdBy)
    {
        ArgumentNullException.ThrowIfNull(code);
        ArgumentNullException.ThrowIfNull(data);
        if (createdBy.FirstErrorCode() is { } actorError)
        {
            return Result<ExternalSystem>.Failure(actorError);
        }

        var system = new ExternalSystem(new ExternalSystemSnapshot(Guid.NewGuid(), code.GetValue(), data, ExternalSystemStatus.Active)
        {
            Audit = AuditValueObject.Create(createdBy.GetValue()).GetValue(),
            Version = 1,
        });
        if (!system.IsValid())
        {
            return Result<ExternalSystem>.Failure(system.BrokenRules.FirstErrorCode());
        }

        var error = CheckReferenceable(data) ?? CheckRepeated(data);
        return error is null ? Result<ExternalSystem>.Success(system) : Result<ExternalSystem>.Failure(error);
    }

    /// <summary>Reemplaza los datos. Vale también con el sistema desactivado, y ahí no se le exige un tipo de objeto activo.</summary>
    public Result Change(ExternalSystemData data, ActorId updatedBy)
    {
        ArgumentNullException.ThrowIfNull(data);
        var details = ExternalSystemDetails.Create(data);
        var error = CheckOrigin(data.Origin)
            ?? details.FirstErrorCode()
            ?? CheckKept(data)
            ?? (Status == ExternalSystemStatus.Active ? CheckReferenceable(data) : null)
            ?? CheckRepeated(data);
        return Write(updatedBy, error, () => SetProps(Props with { Details = details }));
    }

    public Result Activate(ActorId updatedBy) => Switch(ExternalSystemStatus.Active, ExternalSystemErrors.AlreadyActive, updatedBy);

    /// <summary>No admite referencias nuevas; las que ya existen se conservan.</summary>
    public Result Deactivate(ActorId updatedBy) => Switch(ExternalSystemStatus.Inactive, ExternalSystemErrors.AlreadyInactive, updatedBy);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new ExternalSystemValidator(this));
    }

    /// <summary>Entre el grupo y un cliente se corrige; de la suite no se sale ni se entra.</summary>
    private string? CheckOrigin(SystemOrigin origin) =>
        origin != Data.Origin && (origin == SystemOrigin.INTERNAL || Data.Origin == SystemOrigin.INTERNAL)
            ? ExternalSystemErrors.Validation.OriginImmutable
            : null;

    private string? CheckKept(ExternalSystemData data)
    {
        var removed = Data.Instances.Select(i => i.Code).Except(data.Instances.Select(i => i.Code)).Any()
            || Data.ObjectTypes.Select(t => t.Code).Except(data.ObjectTypes.Select(t => t.Code)).Any();
        return removed ? ExternalSystemErrors.EntryRemoved : null;
    }

    /// <summary>Un sistema activo que admite referencias tiene a qué referirse.</summary>
    private static string? CheckReferenceable(ExternalSystemData data) =>
        data.AcceptsReferences && !data.ObjectTypes.Any(t => t.IsActive) ? ExternalSystemErrors.ObjectTypeRequired : null;

    private static string? CheckRepeated(ExternalSystemData data)
    {
        if (data.Instances.DistinctBy(i => i.Code).Count() != data.Instances.Count)
        {
            return ExternalSystemErrors.InstanceDuplicate;
        }

        return data.ObjectTypes.DistinctBy(t => t.Code).Count() == data.ObjectTypes.Count ? null : ExternalSystemErrors.ObjectTypeDuplicate;
    }

    private Result Switch(ExternalSystemStatus status, string already, ActorId updatedBy)
    {
        var error = CanTransitionTo(Status, status) ? null : already;
        return Write(
            updatedBy,
            error ?? (status == ExternalSystemStatus.Active ? CheckReferenceable(Data) : null),
            () => SetProps(Props with { Status = status }));
    }

    /// <summary>Toda escritura con éxito pasa por aquí: aplica, sube la versión y sella la auditoría.</summary>
    private Result Write(ActorId updatedBy, string? error, Action apply)
    {
        if ((updatedBy.FirstErrorCode() ?? error) is { } broken)
        {
            return Result.Failure(broken);
        }

        apply();
        Version++;
        Props.Audit.Update(updatedBy.GetValue());
        TrackingState.MarkAsDirty();
        return Result.Success();
    }
}

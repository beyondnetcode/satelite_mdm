namespace Mdm.Domain.BusinessUnits;

/// <summary>
/// Una unidad de negocio del grupo: depósito, transportes… (C-27 a C-31 de API-MDM-002, D-114). Dato de la plataforma: hay un catálogo para
/// toda la suite, como los demás catálogos de Party (D-069). A qué empresa se asigna lo guarda la Party.
///
/// <para><b>Nada se borra.</b> El código no cambia ni se reutiliza: lo nombran las asignaciones.</para>
/// </summary>
public sealed class BusinessUnit : AggregateRoot<BusinessUnit, BusinessUnitProps>
{
    /// <summary>Reversible. Quedarse en el mismo estado no es una transición.</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [BusinessUnitStatus.Active] = [BusinessUnitStatus.Inactive],
        [BusinessUnitStatus.Inactive] = [BusinessUnitStatus.Active],
    };

    private BusinessUnit(BusinessUnitSnapshot snapshot)
        : base(BusinessUnitProps.From(snapshot))
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        DefineValidTransitions(Transitions);
    }

    public Guid BusinessUnitId => Props.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public BusinessUnitCode Code => Props.Code;

    public BusinessUnitData Data => Props.Data;

    public BusinessUnitStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public static BusinessUnit Load(BusinessUnitSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new BusinessUnit(snapshot);
    }

    /// <summary>Alta: nace activa, en la versión 1. Que el código esté libre lo comprueba quien la guarda, después de estas reglas.</summary>
    public static Result<BusinessUnit> Register(BusinessUnitCode code, BusinessUnitData data, ActorId createdBy)
    {
        ArgumentNullException.ThrowIfNull(code);
        ArgumentNullException.ThrowIfNull(data);
        var error = createdBy.FirstErrorCode() ?? CheckForm(data) ?? code.FirstErrorCode();
        return error is null
            ? Result<BusinessUnit>.Success(new BusinessUnit(
                new BusinessUnitSnapshot(Guid.NewGuid(), code.GetValue(), data.Name.GetValue(), BusinessUnitStatus.Active)
                {
                    Description = data.Description.OrNull(),
                    Audit = AuditValueObject.Create(createdBy.GetValue()).GetValue(),
                    Version = 1,
                }))
            : Result<BusinessUnit>.Failure(error);
    }

    /// <summary>Cambia el nombre y la descripción, también con la unidad desactivada.</summary>
    public Result Change(BusinessUnitData data, ActorId updatedBy)
    {
        ArgumentNullException.ThrowIfNull(data);
        return Write(updatedBy, CheckForm(data), () => SetProps(Props with { Data = data }));
    }

    public Result Activate(ActorId updatedBy) => Switch(BusinessUnitStatus.Active, BusinessUnitErrors.AlreadyActive, updatedBy);

    /// <summary>No se asigna a nadie más. Las asignaciones que ya existen se conservan.</summary>
    public Result Deactivate(ActorId updatedBy) => Switch(BusinessUnitStatus.Inactive, BusinessUnitErrors.AlreadyInactive, updatedBy);

    private static string? CheckForm(BusinessUnitData data) => data.Name.FirstErrorCode() ?? data.Description.FirstErrorCode();

    private Result Switch(BusinessUnitStatus status, string already, ActorId updatedBy) =>
        Write(updatedBy, CanTransitionTo(Status, status) ? null : already, () => SetProps(Props with { Status = status }));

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

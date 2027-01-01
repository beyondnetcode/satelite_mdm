namespace Mdm.Domain.Units;

/// <summary>
/// Una unidad de medida: qué magnitud mide y a cuánto equivale en la de referencia (SC-11 a SC-15 de API-MDM-004, D-109). Dato de la
/// plataforma: hay una para toda la suite, no una por tenant (D-069).
///
/// <para><b>Nada se borra.</b> El código no cambia ni se reutiliza: lo nombran los servicios y las cantidades que guardan los demás sistemas.</para>
/// </summary>
public sealed class UnitOfMeasure : AggregateRoot<UnitOfMeasure, UnitOfMeasureProps>
{
    /// <summary>Reversible. Quedarse en el mismo estado no es una transición.</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [UnitStatus.Active] = [UnitStatus.Inactive],
        [UnitStatus.Inactive] = [UnitStatus.Active],
    };

    private UnitOfMeasure(UnitOfMeasureSnapshot snapshot)
        : base(UnitOfMeasureProps.From(snapshot))
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        DefineValidTransitions(Transitions);
    }

    public Guid UnitId => Props.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public UnitCode Code => Props.Code;

    public UnitOfMeasureData Data => Props.Details.GetValue();

    public UnitStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public static UnitOfMeasure Load(UnitOfMeasureSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new UnitOfMeasure(snapshot);
    }

    /// <summary>Alta, en el estado pedido y en la versión 1. Que el código esté libre lo comprueba quien la guarda, después de estas reglas.</summary>
    public static Result<UnitOfMeasure> Register(NewUnitOfMeasure unit, ActorId createdBy)
    {
        ArgumentNullException.ThrowIfNull(unit);
        var (code, data, status) = unit;
        var error = createdBy.FirstErrorCode() ?? UnitDetails.Create(data).FirstErrorCode() ?? code.FirstErrorCode() ?? CheckConversion(data);
        return error is null
            ? Result<UnitOfMeasure>.Success(new UnitOfMeasure(new UnitOfMeasureSnapshot(Guid.NewGuid(), code.GetValue(), data, status)
            {
                Audit = AuditValueObject.Create(createdBy.GetValue()).GetValue(),
                Version = 1,
            }))
            : Result<UnitOfMeasure>.Failure(error);
    }

    /// <summary>Reemplaza los datos, también con la unidad desactivada. Con <paramref name="status"/>, la deja además en ese estado: es una sola versión.</summary>
    public Result Change(UnitOfMeasureData data, UnitStatus? status, ActorId updatedBy)
    {
        ArgumentNullException.ThrowIfNull(data);
        var details = UnitDetails.Create(data);
        return Write(
            updatedBy, details.FirstErrorCode() ?? CheckConversion(data), () => SetProps(Props with { Details = details, Status = status ?? Status }));
    }

    public Result Activate(ActorId updatedBy) => Switch(UnitStatus.Active, UnitOfMeasureErrors.AlreadyActive, updatedBy);

    /// <summary>Deja de ofrecerse. Los servicios que la usan la conservan.</summary>
    public Result Deactivate(ActorId updatedBy) => Switch(UnitStatus.Inactive, UnitOfMeasureErrors.AlreadyInactive, updatedBy);

    /// <summary>Solo se convierte lo que mide una magnitud con referencia, y siempre a esa: si no, dos unidades de la misma magnitud no se podrían comparar.</summary>
    private static string? CheckConversion(UnitOfMeasureData data)
    {
        if (data.Conversion is not { } conversion)
        {
            return null;
        }

        return UnitConversion.ReferenceOf(data.Dimension) switch
        {
            null => UnitOfMeasureErrors.NotConvertible,
            var reference when reference != conversion.ReferenceUnEce20Code => UnitOfMeasureErrors.ReferenceMismatch,
            _ => null,
        };
    }

    private Result Switch(UnitStatus status, string already, ActorId updatedBy) =>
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

namespace Mdm.Domain.ServiceCategories;

/// <summary>
/// Una categoría de servicio: agrupa los servicios por lo que se presta (SC-06 a SC-10 de API-MDM-004, D-110). Dato de la plataforma:
/// hay una para toda la suite, no una por tenant (D-069).
///
/// <para><b>Nada se borra.</b> El código no cambia ni se reutiliza: lo nombran los servicios.</para>
/// </summary>
public sealed class ServiceCategory : AggregateRoot<ServiceCategory, ServiceCategoryProps>
{
    /// <summary>Reversible. Quedarse en el mismo estado no es una transición.</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [CategoryStatus.Active] = [CategoryStatus.Inactive],
        [CategoryStatus.Inactive] = [CategoryStatus.Active],
    };

    private ServiceCategory(ServiceCategorySnapshot snapshot)
        : base(ServiceCategoryProps.From(snapshot))
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        DefineValidTransitions(Transitions);
    }

    public Guid CategoryId => Props.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public CategoryCode Code => Props.Code;

    public Name Name => Props.Name;

    public CategoryStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public static ServiceCategory Load(ServiceCategorySnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new ServiceCategory(snapshot);
    }

    /// <summary>Alta, en el estado pedido y en la versión 1. Que el código esté libre lo comprueba quien la guarda, después de estas reglas.</summary>
    public static Result<ServiceCategory> Register(NewServiceCategory category, ActorId createdBy)
    {
        ArgumentNullException.ThrowIfNull(category);
        var (code, name, status) = category;
        var error = createdBy.FirstErrorCode() ?? name.FirstErrorCode() ?? code.FirstErrorCode();
        return error is null
            ? Result<ServiceCategory>.Success(new ServiceCategory(new ServiceCategorySnapshot(Guid.NewGuid(), code.GetValue(), name.GetValue(), status)
            {
                Audit = AuditValueObject.Create(createdBy.GetValue()).GetValue(),
                Version = 1,
            }))
            : Result<ServiceCategory>.Failure(error);
    }

    /// <summary>Cambia el nombre, también con la categoría desactivada. Con <paramref name="status"/>, la deja además en ese estado: es una sola versión.</summary>
    public Result Change(Name name, CategoryStatus? status, ActorId updatedBy)
    {
        ArgumentNullException.ThrowIfNull(name);
        return Write(updatedBy, name.FirstErrorCode(), () => SetProps(Props with { Name = name, Status = status ?? Status }));
    }

    public Result Activate(ActorId updatedBy) => Switch(CategoryStatus.Active, ServiceCategoryErrors.AlreadyActive, updatedBy);

    /// <summary>Deja de ofrecerse. Los servicios que la usan la conservan.</summary>
    public Result Deactivate(ActorId updatedBy) => Switch(CategoryStatus.Inactive, ServiceCategoryErrors.AlreadyInactive, updatedBy);

    private Result Switch(CategoryStatus status, string already, ActorId updatedBy) =>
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

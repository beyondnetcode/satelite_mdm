using Mdm.Domain.Parties;

namespace Mdm.Domain.Services;

/// <summary>
/// Raíz del servicio de venta y de compra (ADR-0267, D-111): un solo agregado con uno o dos usos, cada uno con su estado y su tratamiento
/// tributario por país. Es un dato del tenant; sus catálogos, de la plataforma.
///
/// <para><b>Versión e historial.</b> Cada evento sube la versión en uno y queda en el historial con ella: es su <c>ETag</c>, su concurrencia y el
/// orden de lo que pasó. Una escritura puede dejar varios eventos, y una que no cambia nada, ninguno.</para>
///
/// <para><b>Orden de los errores (contrato §2.2).</b> Cada verbo comprueba la forma (400), el permiso que depende del estado (403), los catálogos
/// (422) y las reglas de estado (409), y solo entonces cambia algo.</para>
/// </summary>
public sealed partial class Service : AggregateRoot<Service, ServiceProps>
{
    /// <summary>Los estados del servicio y los de sus usos y asociaciones, que la shell distingue por su tipo.</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [ServiceStatus.Draft] = [ServiceStatus.Active, ServiceStatus.Discarded],
        [ServiceStatus.Active] = [ServiceStatus.Blocked, ServiceStatus.Discontinued],
        [ServiceStatus.Blocked] = [ServiceStatus.Active, ServiceStatus.Discontinued],
        [ServiceStatus.Discontinued] = [],
        [ServiceStatus.Discarded] = [],
        [UsageStatus.Open] = [UsageStatus.Blocked],
        [UsageStatus.Blocked] = [UsageStatus.Open],
        [AssignmentStatus.Active] = [AssignmentStatus.Ended],
        [AssignmentStatus.Ended] = [],
    };

    private readonly List<ServiceEvent> _events = [];

    private Service(ServiceSnapshot snapshot)
        : base(ServiceProps.From(snapshot))
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        DefineValidTransitions(Transitions);
    }

    public Guid ServiceId => Props.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista. Cero en uno nuevo.</summary>
    public long PersistedVersion { get; }

    public ServiceCode Code => Props.Code;

    public ServiceData Data => Props.Details.GetValue();

    public ServiceStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public IReadOnlyList<ServiceUsage> Usages => Props.Usages;

    /// <summary>La solicitud pendiente; con ella el borrador no se toca.</summary>
    public ActivationRequest? Request => Props.Request;

    public FirstActivation? Activation => Props.Activation;

    /// <summary>Lo que pasó desde que se leyó, en orden: quien lo guarda lo añade al historial.</summary>
    public IReadOnlyList<ServiceEvent> Events => _events;

    /// <summary>Publicado: activo o bloqueado.</summary>
    private bool IsLive => Status == ServiceStatus.Active || Status == ServiceStatus.Blocked;

    /// <summary>Rehidrata un servicio persistido.</summary>
    public static Service Load(ServiceSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new Service(snapshot);
    }

    /// <summary>¿Se puede usar ese día? Activo y dentro de su vigencia.</summary>
    public bool IsCurrent(DateOnly day) =>
        Status == ServiceStatus.Active && Data.ValidFrom is { } from && new Validity(from, Data.ValidTo).Includes(day);

    /// <summary>S-02: nace en borrador, con sus usos abiertos y sus tratamientos.</summary>
    public static Result<Service> Draft(NewService data, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        var error = operation.Actor.FirstErrorCode() ?? CheckForm(data) ?? CheckKnown(data, operation.Catalogs) ?? CheckOffered(data, operation);
        if (error is not null)
        {
            return Result<Service>.Failure(error);
        }

        var service = new Service(new ServiceSnapshot(Guid.NewGuid(), data.Code.GetValue(), data.Data, ServiceStatus.Draft)
        {
            Audit = AuditValueObject.Create(operation.Actor.GetValue()).GetValue(),
            Version = 0,
            Usages = [.. data.Usages.Select(u => Build(u, everActivated: false))],
        });
        if (!service.IsValid())
        {
            return Result<Service>.Failure(service.BrokenRules.FirstErrorCode());
        }

        service.Record([Event(ServiceEventTypes.Drafted), .. service.Usages.SelectMany(EventsOf)], operation);
        return Result<Service>.Success(service);
    }

    /// <summary>
    /// S-04: cambia los datos. Tras la primera activación, la unidad y el inicio ya no cambian (<c>INV-SRV-07</c>), y la marca de servicio integral la
    /// cambia quien aprueba. Un código desactivado que ya tenía se conserva.
    /// </summary>
    public Result Change(ServiceData data, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        var details = ServiceDetails.Create(data);
        var error = details.FirstErrorCode()
            ?? CheckChangeAccess(data, operation.CanApprove)
            ?? CheckKnown(data, operation.Catalogs)
            ?? CheckEditable()
            ?? CheckLocked(data)
            ?? CheckOffered(data, Data, operation.Catalogs);
        var events = ChangesTo(data);
        return Write(operation, error, () =>
        {
            SetProps(Props with { Details = details });
            return events;
        });
    }

    /// <summary>S-05: descarta el borrador. Es terminal y su código no se reutiliza.</summary>
    public Result Discard(string? reason, ServiceOperation operation) => ChangeStatus(
        ServiceStatus.Discarded,
        CanTransitionTo(Status, ServiceStatus.Discarded) ? CheckEditable() : CheckNotTerminal() ?? ServiceErrors.NotDraft,
        (operation, Event(ServiceEventTypes.Discarded, new() { Reason = reason })));

    /// <summary>S-10: Active → Blocked.</summary>
    public Result Block(string? reason, ServiceOperation operation) => ChangeStatus(
        ServiceStatus.Blocked,
        CanTransitionTo(Status, ServiceStatus.Blocked) ? null : CheckNotTerminal() ?? ServiceErrors.NotActive,
        (operation, Event(ServiceEventTypes.Blocked, new() { Reason = reason })));

    /// <summary>S-11: Blocked → Active. Un borrador no se activa por aquí.</summary>
    public Result Unblock(string? reason, ServiceOperation operation) => ChangeStatus(
        ServiceStatus.Active,
        Status == ServiceStatus.Blocked ? null : CheckNotTerminal() ?? ServiceErrors.NotBlocked,
        (operation, Event(ServiceEventTypes.Unblocked, new() { Reason = reason })));

    /// <summary>S-12: → Discontinued, terminal. Su vigencia acaba hoy, o el día en que empezaba si aún no había empezado, salvo que acabara antes.</summary>
    public Result Discontinue(string reason, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        var error = CanTransitionTo(Status, ServiceStatus.Discontinued) ? null : CheckNotTerminal() ?? ServiceErrors.NotActive;
        return Write(operation, error, () =>
        {
            var last = Data.ValidFrom is { } from && from > operation.Today ? from : operation.Today;
            var ended = Data.ValidTo is { } to && to <= last ? Data : Data with { ValidTo = last };
            SetProps(Props with { Status = ServiceStatus.Discontinued, Details = ServiceDetails.Create(ended) });
            return [Event(ServiceEventTypes.Discontinued, new() { Reason = reason })];
        });
    }

    /// <summary>403: tras la primera activación, la marca de servicio integral la cambia quien aprueba.</summary>
    public string? CheckChangeAccess(ServiceData data, bool canApprove)
    {
        ArgumentNullException.ThrowIfNull(data);
        return data.IsIntegrated == Data.IsIntegrated ? null : CheckApprover(canApprove);
    }

    /// <summary>403: tras la primera activación, los usos y los tratamientos los cambia quien aprueba.</summary>
    public string? CheckApprover(bool canApprove) => Activation is null || canApprove ? null : ServiceErrors.ApproverRequired;

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new ServiceValidator(this));
    }

    /// <summary>400 y, al final, el código mal formado, que es 422.</summary>
    private static string? CheckForm(NewService data) =>
        ServiceDetails.Create(data.Data).FirstErrorCode()
        ?? (data.Usages.Count == 0 ? ServiceErrors.Validation.UsagesCount : null)
        ?? FirstError(data.Usages, CheckForm)
        ?? data.Code.FirstErrorCode();

    private static string? FirstError<T>(IEnumerable<T> items, Func<T, string?> check) => items.Select(check).FirstOrDefault(e => e is not null);

    /// <summary>422: los códigos existen en su catálogo.</summary>
    private static string? CheckKnown(NewService data, ServiceCatalogs catalogs) =>
        CheckKnown(data.Data, catalogs) ?? FirstError(data.Usages, u => CheckKnown(u, catalogs));

    private static string? CheckKnown(ServiceData data, ServiceCatalogs catalogs)
    {
        if (!catalogs.Categories.ContainsKey(data.CategoryCode))
        {
            return ServiceErrors.CategoryUnknown;
        }

        if (!catalogs.Units.ContainsKey(data.UnitOfMeasureCode))
        {
            return ServiceErrors.UnitUnknown;
        }

        return data.AdditionalDataProfileCode is { } profile && !catalogs.Profiles.ContainsKey(profile) ? ServiceErrors.ProfileUnknown : null;
    }

    private static string? CheckOffered(NewService data, ServiceOperation operation) =>
        (operation.CodeTaken ? ServiceErrors.CodeNotUnique : null)
        ?? CheckOffered(data.Data, null, operation.Catalogs)
        ?? (data.Usages.DistinctBy(u => u.Kind.Id).Count() == data.Usages.Count ? null : ServiceErrors.UsageDuplicate)
        ?? FirstError(data.Usages, u => CheckOffered(u, operation.Catalogs));

    /// <summary>409: lo que se asigna se ofrece. Lo que ya estaba en <paramref name="current"/> no se asigna: se conserva.</summary>
    private static string? CheckOffered(ServiceData data, ServiceData? current, ServiceCatalogs catalogs)
    {
        if (IsWithdrawn(catalogs.Categories, data.CategoryCode, current?.CategoryCode))
        {
            return ServiceErrors.CategoryInactive;
        }

        if (IsWithdrawn(catalogs.Units, data.UnitOfMeasureCode, current?.UnitOfMeasureCode))
        {
            return ServiceErrors.UnitInactive;
        }

        return IsWithdrawn(catalogs.Profiles, data.AdditionalDataProfileCode, current?.AdditionalDataProfileCode) ? ServiceErrors.ProfileInactive : null;
    }

    private static bool IsWithdrawn(IReadOnlyDictionary<string, bool> catalog, string? code, string? current) =>
        code is not null && code != current && !catalog[code];

    private string? CheckLocked(ServiceData data)
    {
        if (Activation is null)
        {
            return null;
        }

        if (data.UnitOfMeasureCode != Data.UnitOfMeasureCode)
        {
            return ServiceErrors.UnitLocked;
        }

        return data.ValidFrom == Data.ValidFrom ? null : ServiceErrors.ValidFromLocked;
    }

    /// <summary><c>INV-SRV-08</c>: uno terminal es de solo lectura.</summary>
    private string? CheckNotTerminal()
    {
        if (Status == ServiceStatus.Discontinued)
        {
            return ServiceErrors.Discontinued;
        }

        return Status == ServiceStatus.Discarded ? ServiceErrors.Discarded : null;
    }

    /// <summary>Con la activación pedida, quien aprueba ve lo mismo que se pidió: nada cambia hasta que se decide o se retira.</summary>
    private string? CheckEditable() => CheckNotTerminal() ?? (Request is null ? null : ServiceErrors.ActivationPending);

    /// <summary>Un evento por dato que cambia.</summary>
    private List<PendingEvent> ChangesTo(ServiceData data)
    {
        (bool Changed, string Type)[] changes =
        [
            (data.Name != Data.Name, ServiceEventTypes.Renamed),
            (data.InvoiceDescription != Data.InvoiceDescription, ServiceEventTypes.DescriptionChanged),
            (data.CategoryCode != Data.CategoryCode, ServiceEventTypes.CategoryChanged),
            (data.UnitOfMeasureCode != Data.UnitOfMeasureCode, ServiceEventTypes.UnitChanged),
            (data.AdditionalDataProfileCode != Data.AdditionalDataProfileCode, ServiceEventTypes.ProfileChanged),
            (data.IsIntegrated != Data.IsIntegrated, ServiceEventTypes.Changed),
            ((data.ValidFrom, data.ValidTo) != (Data.ValidFrom, Data.ValidTo), ServiceEventTypes.ValidityChanged),
        ];
        return [.. changes.Where(c => c.Changed).Select(c => Event(c.Type))];
    }

    private Result ChangeStatus(ServiceStatus target, string? error, (ServiceOperation Operation, PendingEvent Event) change) =>
        Write(change.Operation, error, () =>
        {
            SetProps(Props with { Status = target });
            return [change.Event];
        });

    /// <summary>Toda escritura con éxito pasa por aquí: aplica, anota lo que pasó y sella la auditoría.</summary>
    private Result Write(ServiceOperation operation, string? error, Func<IReadOnlyList<PendingEvent>> apply)
    {
        ArgumentNullException.ThrowIfNull(operation);
        if ((operation.Actor.FirstErrorCode() ?? error) is { } broken)
        {
            return Result.Failure(broken);
        }

        var events = apply();
        if (events.Count > 0)
        {
            Record(events, operation);
            Props.Audit.Update(operation.Actor.GetValue());
            TrackingState.MarkAsDirty();
        }

        return Result.Success();
    }

    private void Record(IEnumerable<PendingEvent> events, ServiceOperation operation)
    {
        foreach (var (type, detail) in events)
        {
            Version++;
            _events.Add(new ServiceEvent(type, Version, operation.Now, operation.Actor.GetValue()) { Detail = detail });
        }
    }

    private static PendingEvent Event(string type, ServiceEventDetail? detail = null) => new(type, detail ?? ServiceEventDetail.None);

    /// <summary>Un evento antes de tener versión.</summary>
    private sealed record PendingEvent(string Type, ServiceEventDetail Detail);
}

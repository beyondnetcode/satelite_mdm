namespace Mdm.Domain.Regional;

/// <summary>
/// Una moneda de ISO 4217 (D-068, D-108). Dato de la plataforma: hay una para toda la suite, no una por tenant (D-069).
///
/// <para><b>Nada se borra.</b> El código no cambia ni se reutiliza: los importes que guardan los demás sistemas lo nombran.</para>
/// </summary>
public sealed class Currency : AggregateRoot<Currency, CurrencyProps>
{
    /// <summary>Reversible. Quedarse en el mismo estado no es una transición.</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [CurrencyStatus.Active] = [CurrencyStatus.Inactive],
        [CurrencyStatus.Inactive] = [CurrencyStatus.Active],
    };

    private Currency(CurrencySnapshot snapshot)
        : base(CurrencyProps.From(snapshot))
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        DefineValidTransitions(Transitions);
    }

    public Guid CurrencyId => Props.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public CurrencyCode Code => Props.Code;

    public CurrencyNumericCode NumericCode => Props.NumericCode;

    public Name Name => Props.Name;

    public MinorUnits MinorUnits => Props.MinorUnits;

    public CurrencyStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public static Currency Load(CurrencySnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new Currency(snapshot);
    }

    /// <summary>Alta: nace activa, en la versión 1. Que los códigos estén libres lo comprueba quien la guarda, después de estas reglas.</summary>
    public static Result<Currency> Register(CurrencyCode code, CurrencyData data, ActorId createdBy)
    {
        ArgumentNullException.ThrowIfNull(code);
        ArgumentNullException.ThrowIfNull(data);
        if ((createdBy.FirstErrorCode() ?? code.FirstErrorCode() ?? ErrorOf(data)) is { } error)
        {
            return Result<Currency>.Failure(error);
        }

        return Result<Currency>.Success(new Currency(new CurrencySnapshot(Guid.NewGuid(), code.GetValue(), data, CurrencyStatus.Active)
        {
            Audit = AuditValueObject.Create(createdBy.GetValue()).GetValue(),
            Version = 1,
        }));
    }

    /// <summary>Corrige el nombre, el número o los decimales. Vale también con la moneda desactivada.</summary>
    public Result Change(CurrencyData data, ActorId updatedBy)
    {
        ArgumentNullException.ThrowIfNull(data);
        return Write(updatedBy, ErrorOf(data), () => SetProps(Props with
        {
            NumericCode = CurrencyNumericCode.Create(data.NumericCode),
            Name = Name.Create(data.Name),
            MinorUnits = MinorUnits.Create(data.MinorUnits),
        }));
    }

    public Result Activate(ActorId updatedBy) => Switch(CurrencyStatus.Active, CurrencyErrors.AlreadyActive, updatedBy);

    /// <summary>Deja de ofrecerse. No se puede mientras un país la tenga en su configuración regional.</summary>
    public Result Deactivate(bool inUse, ActorId updatedBy) =>
        inUse && Status == CurrencyStatus.Active
            ? Result.Failure(CurrencyErrors.InUse)
            : Switch(CurrencyStatus.Inactive, CurrencyErrors.AlreadyInactive, updatedBy);

    private static string? ErrorOf(CurrencyData data) =>
        CurrencyNumericCode.Create(data.NumericCode).FirstErrorCode()
        ?? Name.Create(data.Name).FirstErrorCode()
        ?? MinorUnits.Create(data.MinorUnits).FirstErrorCode();

    private Result Switch(CurrencyStatus status, string already, ActorId updatedBy) =>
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

using System.Security.Cryptography;
using System.Text;

namespace Mdm.Domain.TaxCatalogs;

/// <summary>
/// Un tipo de afectación o un código de detracción de un país (SC-16 a SC-25 de API-MDM-004, D-119). Dato de la plataforma: hay uno para toda
/// la suite, no uno por tenant (D-069).
///
/// <para><b>Nada se borra.</b> El código no cambia ni se reutiliza: lo nombran los tratamientos tributarios de los servicios. Desactivarlo no
/// los toca; solo impide elegirlo en uno nuevo (INV-SRV-05). La tasa vive solo aquí: cambiarla alcanza a todos los servicios que lo usan.</para>
/// </summary>
public sealed class TaxCatalogEntry : AggregateRoot<TaxCatalogEntry, TaxCatalogEntryProps>
{
    /// <summary>Reversible. Quedarse en el mismo estado no es una transición.</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [TaxCatalogStatus.Active] = [TaxCatalogStatus.Inactive],
        [TaxCatalogStatus.Inactive] = [TaxCatalogStatus.Active],
    };

    private TaxCatalogEntry(TaxCatalogSnapshot snapshot)
        : base(TaxCatalogEntryProps.From(snapshot))
    {
        EntryId = IdOf(snapshot.Key);
        SetId(EntryId.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        DefineValidTransitions(Transitions);
    }

    /// <summary>Las tablas no guardan un identificador; este sale del catálogo y del código, que no cambian. Con él lo nombra la auditoría.</summary>
    public Guid EntryId { get; }

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public TaxCatalogKey Key => Props.Key;

    public OfficialTaxCode OfficialCode => Props.OfficialCode;

    public Name Name => Props.Name;

    public TaxCatalogStatus Status => Props.Status;

    /// <summary>Vacíos en un tipo de afectación.</summary>
    public IReadOnlyList<DetractionRate> Rates => Props.Rates.GetValue();

    /// <summary>Nula si nunca se activó desde MDM: los de la carga inicial nacieron activos.</summary>
    public FirstTaxActivation? FirstActivation => Props.FirstActivation;

    /// <summary>Nula si nadie lo contrastó con la fuente oficial, o si su nombre o sus tramos cambiaron después (G-807).</summary>
    public TaxVerification? Verification => Props.Verification;

    public AuditValueObject Audit => Props.Audit;

    private TaxCatalogErrorSet Errors => Props.Key.Kind.Errors;

    public static Guid IdOf(TaxCatalogKey key)
    {
        ArgumentNullException.ThrowIfNull(key);
        return new Guid(SHA256.HashData(Encoding.UTF8.GetBytes($"mdm/{key.Kind.Errors.Prefix}/{key.Code}"))[..16]);
    }

    public static TaxCatalogEntry Load(TaxCatalogSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new TaxCatalogEntry(snapshot);
    }

    /// <summary>Alta, en el estado pedido y en la versión 1. Que los códigos estén libres lo comprueba quien la guarda, después de estas reglas.</summary>
    public static Result<TaxCatalogEntry> Register(NewTaxCatalogEntry entry, TaxCatalogOperation operation)
    {
        ArgumentNullException.ThrowIfNull(entry);
        ArgumentNullException.ThrowIfNull(operation);
        var error = operation.Actor.FirstErrorCode() ?? entry.Name.FirstErrorCode() ?? CheckCodes(entry) ?? entry.Rates.FirstErrorCode();
        if (error is not null)
        {
            return Result<TaxCatalogEntry>.Failure(error);
        }

        var key = new TaxCatalogKey(entry.Kind, entry.CountryCode, entry.Code.GetValue());
        return Result<TaxCatalogEntry>.Success(new TaxCatalogEntry(new TaxCatalogSnapshot(key, entry.OfficialCode.GetValue(), entry.Name.GetValue())
        {
            Status = entry.Status,
            Audit = AuditValueObject.Create(operation.Actor.GetValue()).GetValue(),
            Version = 1,
            FirstActivation = entry.Status == TaxCatalogStatus.Active ? ActivationBy(operation) : null,
            Rates = entry.Rates.GetValue(),
        }));
    }

    /// <summary>
    /// Cambia el nombre y, si llegan, reemplaza todos los tramos, también los pasados y con el código desactivado. Con estado, lo deja además en él:
    /// es una sola versión. Si el nombre o los tramos quedan distintos, lo contrastado ya no es lo guardado y la marca se retira (D-135).
    /// </summary>
    public Result Change(TaxCatalogChange change, TaxCatalogOperation operation)
    {
        ArgumentNullException.ThrowIfNull(change);
        var sameCode = change.Code is not { } code || code.GetValue() == Key.Code;
        var error = change.Name.FirstErrorCode() ?? (sameCode ? null : Errors.CodeImmutable) ?? change.Rates.FirstErrorCode();
        return Write(operation, error, () =>
        {
            var rates = change.Rates ?? Props.Rates;
            var isSame = change.Name.GetValue() == Name.GetValue() && rates.GetValue().SequenceEqual(Rates);
            SetProps(Props with { Name = change.Name, Rates = rates, Verification = isSame ? Verification : null });
            SetStatus(change.Status ?? Status, operation);
        });
    }

    public Result Activate(TaxCatalogOperation operation) => Switch(TaxCatalogStatus.Active, Errors.AlreadyActive, operation);

    /// <summary>Deja de ofrecerse. Los tratamientos que lo usan lo conservan.</summary>
    public Result Deactivate(TaxCatalogOperation operation) => Switch(TaxCatalogStatus.Inactive, Errors.AlreadyInactive, operation);

    /// <summary>Deja constancia de quién lo contrastó con la fuente oficial y cuándo, también con el código desactivado. No cambia de dónde vino.</summary>
    public Result Verify(TaxCatalogOperation operation) =>
        Write(operation, Verification is null ? null : Errors.AlreadyVerified, () =>
            SetProps(Props with { Verification = new TaxVerification(operation.Now, operation.Actor.GetValue()) }));

    private static string? CheckCodes(NewTaxCatalogEntry entry)
    {
        if (entry.Code.FirstErrorCode() is not null || !entry.Code.IsOf(entry.CountryCode))
        {
            return entry.Kind.Errors.CodeInvalid;
        }

        return entry.OfficialCode.FirstErrorCode() is null ? null : entry.Kind.Errors.OfficialCodeInvalid;
    }

    private static FirstTaxActivation ActivationBy(TaxCatalogOperation operation) => new(operation.Now, operation.Actor.GetValue());

    private Result Switch(TaxCatalogStatus status, string already, TaxCatalogOperation operation) =>
        Write(operation, CanTransitionTo(Status, status) ? null : already, () => SetStatus(status, operation));

    /// <summary>La primera activación se anota una vez. En uno que ya estaba activo, como los de la carga inicial, no se inventa.</summary>
    private void SetStatus(TaxCatalogStatus status, TaxCatalogOperation operation)
    {
        var isFirst = status == TaxCatalogStatus.Active && Status != status && FirstActivation is null;
        SetProps(Props with { Status = status, FirstActivation = isFirst ? ActivationBy(operation) : FirstActivation });
    }

    /// <summary>Toda escritura con éxito pasa por aquí: aplica, sube la versión y sella la auditoría.</summary>
    private Result Write(TaxCatalogOperation operation, string? error, Action apply)
    {
        ArgumentNullException.ThrowIfNull(operation);
        if ((operation.Actor.FirstErrorCode() ?? error) is { } broken)
        {
            return Result.Failure(broken);
        }

        apply();
        Version++;
        Props.Audit.Update(operation.Actor.GetValue());
        TrackingState.MarkAsDirty();
        return Result.Success();
    }
}

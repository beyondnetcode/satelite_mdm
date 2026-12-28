namespace Mdm.Domain.Locations;

/// <summary>
/// Un sitio físico concreto del tenant (ADR-MDM-003): un almacén, una planta, un patio. Quien lo usa guarda su identificador; la
/// ubicación no sabe quién es ni para qué. Referencia el territorio, que es de la suite, y no lo copia.
///
/// <para><b>Corregir no es mudarse.</b> Una corrección edita la ubicación y llega a todos sus usos. Mudarse es crear otra: por eso el
/// país no cambia. La dirección se corrige, pero no se quita, porque hay usos que la necesitan.</para>
/// </summary>
public sealed class Location : AggregateRoot<Location, LocationProps>
{
    private readonly List<LocationIdentifier> _identifiers;

    private Location(LocationSnapshot snapshot)
        : base(new LocationProps(Code.Create(snapshot.Code), AuditValueObject.Load(snapshot.Audit)) { Data = snapshot.Data, Status = snapshot.Status })
    {
        LocationId = snapshot.Id;
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        _identifiers = [.. snapshot.Identifiers];
    }

    public Guid LocationId { get; }

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public Code Code => Props.Code;

    public LocationData Data => Props.Data;

    public LocationStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public IReadOnlyList<LocationIdentifier> Identifiers => _identifiers;

    /// <summary>¿Admite usos nuevos ese día? Los que ya la usan la siguen resolviendo siempre.</summary>
    public bool IsUsableOn(DateOnly day) => Status == LocationStatus.Active && Data.Validity.Includes(day);

    public static Location Load(LocationSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new Location(snapshot);
    }

    /// <summary>Alta: nace activa, en la versión 1.</summary>
    public static Result<Location> Register(Code code, LocationData data, LocationOperation operation)
    {
        ArgumentNullException.ThrowIfNull(code);
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        var error = CheckData(data, null, operation) ?? (operation.Facts.CodeTaken ? LocationErrors.CodeNotUnique : null);
        return error is not null
            ? Result<Location>.Failure(error)
            : Result<Location>.Success(new Location(new LocationSnapshot(Guid.NewGuid(), code.GetValue(), data, LocationStatus.Active)
            {
                Audit = AuditValueObject.Create(operation.Actor.GetValue()).GetValue(),
                Version = 1,
            }));
    }

    /// <summary>Corrige los datos. Vale también con la ubicación inactiva: sus usos anteriores la siguen leyendo.</summary>
    public Result Change(LocationData data, LocationOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        return Write(operation, CheckData(data, this, operation), () => SetProps(Props.With(data)));
    }

    public Result Activate(LocationOperation operation) => Switch(LocationStatus.Active, LocationErrors.AlreadyActive, operation);

    /// <summary>No admite usos nuevos y sigue resolviendo los que tiene.</summary>
    public Result Deactivate(LocationOperation operation) => Switch(LocationStatus.Inactive, LocationErrors.AlreadyInactive, operation);

    public LocationIdentifier? FindIdentifier(Guid id) => _identifiers.Find(i => i.Id == id);

    public Result<Guid> AddIdentifier(LocationIdentifierKey key, Validity validity, LocationOperation operation)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(operation);
        var error = CheckKey(key) ?? (operation.Facts.IdentifierTaken ? LocationErrors.IdentifierDuplicate : null);
        var added = new LocationIdentifier(Guid.NewGuid(), key, validity);
        var written = Write(operation, error, () => _identifiers.Add(added));
        return written.IsFailure ? Result<Guid>.Failure(written.Error) : Result<Guid>.Success(added.Id);
    }

    public Result EndIdentifier(Guid id, DateOnly validTo, LocationOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        var current = FindIdentifier(id);
        if (current is null)
        {
            return Result.Failure(LocationErrors.NotFound);
        }

        return Write(
            operation,
            current.Validity.To is null ? null : LocationErrors.IdentifierAlreadyEnded,
            () => _identifiers[_identifiers.IndexOf(current)] = current with { Validity = current.Validity with { To = validTo } });
    }

    /// <summary>El código de un sistema externo dice de cuál es; los demás esquemas no lo llevan.</summary>
    private static string? CheckKey(LocationIdentifierKey key)
    {
        if (!LocationSchemes.All.Contains(key.Scheme))
        {
            return LocationErrors.Validation.SchemeInvalid;
        }

        if (key.Scheme == LocationSchemes.Erp != key.ExternalSystemId is not null)
        {
            return key.ExternalSystemId is null ? LocationErrors.Validation.ExternalSystemRequired : LocationErrors.Validation.ExternalSystemNotAllowed;
        }

        return key.Scheme == LocationSchemes.Gln && !LocationSchemes.IsGln(key.Value) ? LocationErrors.Validation.GlnInvalid : null;
    }

    private static string? CheckData(LocationData data, Location? current, LocationOperation operation) =>
        CheckKept(data, current?.Data)
        ?? CheckType(data.TypeCode, current?.Data.TypeCode, operation.Catalogs)
        ?? CheckTerritory(data, current?.Data, operation)
        ?? CheckPoint(data.Point, current?.Data.Point, operation.Catalogs)
        ?? CheckParent(data.ParentLocationId, current, operation.Facts);

    /// <summary>Un tipo desactivado después lo conserva quien ya lo tenía.</summary>
    private static string? CheckType(string code, string? current, LocationCatalogs catalogs) =>
        code == current || catalogs.Types.Contains(code) ? null : LocationErrors.TypeUnknown;

    /// <summary>Un punto geocodificado dice de qué fuente es, y su licencia permite conservarlo. El que ya estaba guardado no se vuelve a mirar.</summary>
    private static string? CheckPoint(GeoPoint? point, GeoPoint? current, LocationCatalogs catalogs)
    {
        if (point is null)
        {
            return null;
        }

        if (point.Source == GeoPointSource.Geocoded != point.SourceCode is not null)
        {
            return point.SourceCode is null ? LocationErrors.Validation.PointSourceCodeRequired : LocationErrors.Validation.PointSourceCodeNotAllowed;
        }

        return point.SourceCode is null || point.SourceCode == current?.SourceCode || catalogs.StorableSources.Contains(point.SourceCode)
            ? null
            : LocationErrors.PointSourceNotStorable;
    }

    /// <summary>Lo que siempre hace falta y lo que una corrección no puede cambiar: otro país es otro sitio, y hay usos que necesitan la dirección.</summary>
    private static string? CheckKept(LocationData data, LocationData? current)
    {
        if (!data.HasPosition)
        {
            return LocationErrors.Validation.PositionRequired;
        }

        if (current is null)
        {
            return null;
        }

        if (current.CountryCode != data.CountryCode)
        {
            return LocationErrors.CountryImmutable;
        }

        return current.Lines is not null && data.Lines is null ? LocationErrors.AddressImmutable : null;
    }

    /// <summary>Con dirección valen sus reglas; sin ella, el lugar puede ser de cualquier nivel.</summary>
    private static string? CheckTerritory(LocationData data, LocationData? current, LocationOperation operation)
    {
        var context = new AddressContext(operation.Catalogs.Countries, operation.Facts.Address);
        if (data.Address is { } address)
        {
            return AddressRules.Check(address, current?.Address, context);
        }

        (string, Guid?)? before = current is null ? null : (current.CountryCode, current.GeoPlaceId);
        return AddressRules.CheckTerritory((data.CountryCode, data.GeoPlaceId), before, context);
    }

    private static string? CheckParent(Guid? parent, Location? current, LocationFacts facts)
    {
        if (parent is null)
        {
            return null;
        }

        if (current is not null && (parent == current.LocationId || facts.ParentChain.Contains(current.LocationId)))
        {
            return LocationErrors.ParentCycle;
        }

        return facts.ParentChain.Contains(parent.Value) ? null : LocationErrors.ParentNotFound;
    }

    private Result Switch(LocationStatus status, string already, LocationOperation operation) =>
        Write(operation, Status == status ? already : null, () => SetProps(Props.With(status)));

    /// <summary>Toda escritura con éxito pasa por aquí: aplica, sube la versión y sella la auditoría.</summary>
    private Result Write(LocationOperation operation, string? error, Action apply)
    {
        ArgumentNullException.ThrowIfNull(operation);
        if (error is not null)
        {
            return Result.Failure(error);
        }

        apply();
        Version++;
        Props.Audit.Update(operation.Actor.GetValue());
        TrackingState.MarkAsDirty();
        return Result.Success();
    }
}

namespace Mdm.Domain.Parties;

/// <summary>
/// Raíz del socio de negocio (ADR-0264, D-074): una persona u organización con sus identificadores, roles, clasificaciones,
/// sedes con sus lugares de llenado y, si es empresa del grupo, unidades de negocio. En pantallas y eventos se llama <c>BusinessPartner</c>; es la misma entidad.
///
/// <para><b>Versión.</b> Sube en toda escritura con éxito, también en la de una parte: es su <c>ETag</c> y su concurrencia.</para>
///
/// <para><b>Orden de los errores (contrato §2.2).</b> Cada verbo comprueba primero los catálogos (422), después que la Party se
/// pueda modificar y sus reglas de estado (409), y solo entonces cambia algo.</para>
/// </summary>
public sealed partial class Party : AggregateRoot<Party, PartyProps>
{
    /// <summary>Los estados de la Party, los de sus roles, los de sus unidades de negocio y los de sus lugares y zonas de llenado, que la shell distingue por su tipo. <c>Merged</c> espera a la fusión (G-548).</summary>
    private static readonly Dictionary<object, List<object>> Transitions = new()
    {
        [PartyStatus.Active] = [PartyStatus.Suspended, PartyStatus.Archived],
        [PartyStatus.Suspended] = [PartyStatus.Active, PartyStatus.Archived],
        [PartyStatus.Archived] = [],
        [PartyStatus.Merged] = [],
        [PartyRoleStatus.Active] = [PartyRoleStatus.Suspended, PartyRoleStatus.Terminated],
        [PartyRoleStatus.Suspended] = [PartyRoleStatus.Active, PartyRoleStatus.Terminated],
        [PartyRoleStatus.Terminated] = [],
        [AssignmentStatus.Active] = [AssignmentStatus.Ended],
        [AssignmentStatus.Ended] = [],
        [FillingSiteStatus.Active] = [FillingSiteStatus.Inactive, FillingSiteStatus.Closed],
        [FillingSiteStatus.Inactive] = [FillingSiteStatus.Active, FillingSiteStatus.Closed],
        [FillingSiteStatus.Closed] = [],
        [FillingZoneStatus.Active] = [FillingZoneStatus.Inactive],
        [FillingZoneStatus.Inactive] = [FillingZoneStatus.Active],
    };

    private readonly List<PartyRole> _roles;
    private readonly List<PartyClassification> _classifications;
    private readonly List<Establishment> _establishments;
    private readonly List<BusinessUnitAssignment> _assignments;
    private readonly List<FillingSite> _fillingSites;

    private Party(PartySnapshot snapshot)
        : base(PartyProps.From(snapshot))
    {
        SetId(snapshot.Id.ToString());
        Version = snapshot.Version;
        PersistedVersion = snapshot.Version;
        _roles = [.. snapshot.Roles];
        _classifications = [.. snapshot.Classifications];
        _establishments = [.. snapshot.Establishments];
        _assignments = [.. snapshot.BusinessUnits];
        _fillingSites = [.. snapshot.FillingSites];
        DefineValidTransitions(Transitions);
    }

    public Guid PartyId => Props.Id;

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public PartyType Type => Props.Type;

    public Code Code => Props.Code;

    public PartyNames Names => Props.Name.GetValue();

    public PartyStatus Status => Props.Status;

    public AuditValueObject Audit => Props.Audit;

    public IReadOnlyList<PartyIdentifier> Identifiers => Props.Identifiers;

    public IReadOnlyList<PartyRole> Roles => _roles;

    public IReadOnlyList<PartyClassification> Classifications => _classifications;

    public IReadOnlyList<Establishment> Establishments => _establishments;

    public IReadOnlyList<BusinessUnitAssignment> BusinessUnits => _assignments;

    public IReadOnlyList<FillingSite> FillingSites => _fillingSites;

    /// <summary>Rehidrata una Party persistida.</summary>
    public static Party Load(PartySnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        return new Party(snapshot);
    }

    /// <summary>Alta: nace activa, con su identificador primario y sus roles iniciales, en la versión 1.</summary>
    public static Result<Party> Register(NewParty data, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        if (operation.Actor.FirstErrorCode() is { } actorError)
        {
            return Result<Party>.Failure(actorError);
        }

        var party = new Party(new PartySnapshot(Guid.NewGuid(), data.Type, data.Code.GetValue(), data.Names, PartyStatus.Active)
        {
            Audit = AuditValueObject.Create(operation.Actor.GetValue()).GetValue(),
            Version = 1,
            Identifiers = [new PartyIdentifier(Guid.NewGuid(), data.Identifier.Key, IsPrimary: true, new Validity(data.Identifier.ValidFrom, null))],
        });

        var error = party.IsValid() ? CheckForm(data) : party.BrokenRules.FirstErrorCode();
        error ??= party.CheckRegistration(data, operation);
        if (error is not null)
        {
            return Result<Party>.Failure(error);
        }

        foreach (var role in data.Roles)
        {
            error = party.CheckRoleState(role, operation);
            if (error is not null)
            {
                return Result<Party>.Failure(error);
            }

            party.AddRole(role);
        }

        return Result<Party>.Success(party);
    }

    /// <summary>Cambia la razón social y el nombre comercial.</summary>
    public Result Rename(PartyNames names, PartyOperation operation)
    {
        var name = PartyName.Create(names);
        return Write(operation, name.FirstErrorCode() ?? CheckWritable(), () => SetProps(Props with { Name = name }));
    }

    /// <summary>Active → Suspended.</summary>
    public Result Suspend(PartyOperation operation) => ChangeStatus(PartyStatus.Suspended, PartyErrors.AlreadySuspended, operation);

    /// <summary>Suspended → Active.</summary>
    public Result Activate(PartyOperation operation) => ChangeStatus(PartyStatus.Active, PartyErrors.AlreadyActive, operation);

    /// <summary>→ Archived, terminal. No termina roles ni cierra sedes; su código y su identificador siguen ocupados.</summary>
    public Result Archive(PartyOperation operation) => ChangeStatus(PartyStatus.Archived, PartyErrors.Archived, operation);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new PartyValidator(this));
    }

    /// <summary>La forma de las partes con que nace, que no están en sus Props.</summary>
    private static string? CheckForm(NewParty data) =>
        PartyIdentifierCode.Create(data.Identifier.Key).FirstErrorCode()
        ?? data.Roles.Select(role => RoleAssignment.Create(role).FirstErrorCode()).FirstOrDefault(e => e is not null);

    private string? CheckRegistration(NewParty data, PartyOperation operation)
    {
        // Las personas esperan la decisión sobre datos personales (ADR-0293).
        if (data.Type == PartyType.PERSON)
        {
            return PartyErrors.PersonNotSupported;
        }

        var error = CheckIdentifierValue(data.Identifier.Key, operation.Catalogs)
            ?? data.Roles.Select(role => CheckRoleValue(role, operation)).FirstOrDefault(e => e is not null);
        if (error is not null)
        {
            return error;
        }

        if (operation.Facts.CodeTaken)
        {
            return PartyErrors.CodeNotUnique;
        }

        return operation.Facts.IdentifierTaken ? PartyErrors.IdentifierDuplicate : null;
    }

    /// <summary>Lo que no admite la tabla se explica con el estado terminal en que está o, si no, con <paramref name="repeated"/>.</summary>
    private Result ChangeStatus(PartyStatus target, string repeated, PartyOperation operation) =>
        Write(
            operation,
            CanTransitionTo(Status, target) ? null : CheckWritable() ?? repeated,
            () => SetProps(Props with { Status = target }));

    /// <summary><c>INV-PTY-11</c>.</summary>
    private string? CheckWritable()
    {
        if (Status == PartyStatus.Archived)
        {
            return PartyErrors.Archived;
        }

        return Status == PartyStatus.Merged ? PartyErrors.Merged : null;
    }

    /// <summary>Con la Party suspendida no se añade ni se reactiva nada.</summary>
    private string? CheckActive() => CheckWritable() ?? (Status == PartyStatus.Active ? null : PartyErrors.NotActive);

    /// <summary>Toda escritura con éxito pasa por aquí: aplica, sube la versión y sella la auditoría.</summary>
    private Result Write(PartyOperation operation, string? error, Action apply)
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

    private Result<Guid> Write(PartyOperation operation, string? error, Func<Guid> apply)
    {
        var id = Guid.Empty;
        var written = Write(operation, error, () => { id = apply(); });
        return written.IsFailure ? Result<Guid>.Failure(written.Error) : Result<Guid>.Success(id);
    }

    private static void Replace<T>(List<T> parts, T current, T changed) => parts[parts.IndexOf(current)] = changed;
}

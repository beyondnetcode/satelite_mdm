namespace Mdm.Domain.Parties;

/// <content>Las unidades de negocio que opera una empresa del grupo (BU-03 a BU-05, D-114).</content>
public sealed partial class Party
{
    public BusinessUnitAssignment? FindAssignment(Guid id) => _assignments.Find(a => a.Id == id);

    /// <summary>
    /// ¿Cuenta ese día? Ella y su rol lo cubren y, si es hoy, la Party y el rol están activos. De otro día no se sabe: el estado no guarda historia.
    /// </summary>
    public bool IsEffective(BusinessUnitAssignment assignment, DateOnly day, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(assignment);
        return FindRole(assignment.RoleId) is { } role
            && assignment.Validity.Includes(day)
            && role.Validity.Includes(day)
            && (day != today || (Status == PartyStatus.Active && role.Status == PartyRoleStatus.Active));
    }

    /// <summary>
    /// Asigna una unidad de negocio con los sistemas que usa. La habilita el rol vigente hoy de un tipo que las admite; su vigencia cabe en la
    /// del rol.
    /// </summary>
    public Result<Guid> AssignBusinessUnit(NewAssignment data, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        if ((AssignmentRequest.Create(data).FirstErrorCode() ?? CheckAssignment(data, operation)) is { } invalid)
        {
            return Result<Guid>.Failure(invalid);
        }

        var role = EnablingRole(operation);
        var plan = SystemPlan.For([], (data.Terms, data.Validity), operation);
        var error = CheckBusinessUnit(operation.Facts.BusinessUnitIsActive)
            ?? plan.Error
            ?? CheckWithinRole(role, data.Validity)
            ?? CheckActive()
            ?? (role is null ? PartyBusinessUnitErrors.RoleRequired : null)
            ?? CheckAssignmentOverlap(null, data.BusinessUnitCode, data.Validity);
        return Write(operation, error, () =>
        {
            var added = new BusinessUnitAssignment(Guid.NewGuid(), data.BusinessUnitCode, role!.Id, AssignmentStatus.Active, data.Validity)
            {
                Observations = data.Terms.Observations,
                Systems = plan.Systems,
                Audit = new AssignmentAudit(operation.Now, operation.Actor.GetValue()),
            };
            _assignments.Add(added);
            return added.Id;
        });
    }

    /// <summary>
    /// Reemplaza el «hasta», las observaciones y los sistemas en uso. Añadir un sistema exige la Party activa y el rol vigente; lo demás se
    /// admite también con la Party o el rol suspendidos.
    /// </summary>
    public Result ChangeAssignment(Guid id, AssignmentTerms terms, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(terms);
        ArgumentNullException.ThrowIfNull(operation);
        var assignment = FindAssignment(id);
        if (assignment is null)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        var validity = assignment.Validity with { To = terms.ValidTo };
        if ((AssignmentDetails.Create(terms).FirstErrorCode() ?? CheckAssignmentEnd(assignment, terms.ValidTo)) is { } invalid)
        {
            return Result.Failure(invalid);
        }

        var plan = SystemPlan.For(assignment.Systems, (terms, validity), operation);
        var error = plan.Error
            ?? CheckWithinRole(FindRole(assignment.RoleId), validity)
            ?? CheckNotEnded(assignment)
            ?? (plan.Adds ? CheckCanAdd(assignment, operation) : null)
            ?? CheckAssignmentOverlap(id, assignment.BusinessUnitCode, validity);
        return Write(operation, error, () => Replace(_assignments, assignment, assignment with
        {
            Validity = validity,
            Observations = terms.Observations,
            Systems = plan.Systems,
            Audit = assignment.Audit with { UpdatedAt = operation.Now, UpdatedBy = operation.Actor.GetValue() },
        }));
    }

    /// <summary>
    /// Termina la asignación, sin vuelta atrás. Sin fecha, hoy o su «hasta», lo que llegue antes; una que no empezó queda anulada. Se admite con
    /// la Party o el rol suspendidos.
    /// </summary>
    public Result EndAssignment(Guid id, DateOnly? validTo, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        var assignment = FindAssignment(id);
        if (assignment is null)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        var error = CheckEndDate(assignment, validTo)
            ?? CheckNotEnded(assignment);
        return Write(operation, error, () => Close(assignment, validTo ?? EndOf(assignment, operation.Today), operation));
    }

    /// <summary>400: con un rol que tiene «hasta», la asignación también lo necesita (<c>INV-PTY-29</c>).</summary>
    public string? CheckAssignment(NewAssignment data, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        return CheckEndRequired(EnablingRole(operation), data.Terms.ValidTo);
    }

    /// <summary>400: el «hasta» que se pide no es anterior al «desde» y no falta si el rol termina.</summary>
    public string? CheckAssignmentEnd(BusinessUnitAssignment assignment, DateOnly? validTo)
    {
        ArgumentNullException.ThrowIfNull(assignment);
        return ValidityPeriod.Create(assignment.Validity with { To = validTo }).FirstErrorCode() ?? CheckEndRequired(FindRole(assignment.RoleId), validTo);
    }

    /// <summary>400: terminar no alarga, y como pronto la anula.</summary>
    public static string? CheckEndDate(BusinessUnitAssignment assignment, DateOnly? validTo)
    {
        ArgumentNullException.ThrowIfNull(assignment);
        if (validTo < assignment.Validity.From.AddDays(-1))
        {
            return PartyErrors.Validation.ValidToBeforeValidFrom;
        }

        return validTo > assignment.Validity.To ? PartyErrors.Validation.ValidToAfterCurrentValidTo : null;
    }

    /// <summary><c>INV-PTY-30</c>: al terminar el rol que las habilita, sus asignaciones terminan con él, en la misma escritura.</summary>
    private void EndAssignmentsOf(Guid roleId, DateOnly validTo, PartyOperation operation)
    {
        foreach (var assignment in _assignments.FindAll(a => a.RoleId == roleId && a.Status == AssignmentStatus.Active))
        {
            Close(assignment, EndOf(assignment, validTo), operation);
        }
    }

    private void Close(BusinessUnitAssignment assignment, DateOnly validTo, PartyOperation operation) =>
        Replace(_assignments, assignment, assignment.End(validTo, new AssignmentClosure(operation.Now, operation.Actor.GetValue())));

    /// <summary>Ese día o su «hasta», lo que llegue antes, sin bajar del día anterior a su «desde».</summary>
    private static DateOnly EndOf(BusinessUnitAssignment assignment, DateOnly day)
    {
        var (from, to) = assignment.Validity;
        var end = to < day ? to.Value : day;
        var cancelled = from.AddDays(-1);
        return end < cancelled ? cancelled : end;
    }

    /// <summary>El rol vigente de un tipo que admite unidades: a lo sumo uno, porque dos iguales no se solapan (<c>INV-PTY-05</c>, <c>INV-PTY-27</c>).</summary>
    private PartyRole? EnablingRole(PartyOperation operation) =>
        _roles.Find(r => r.IsCurrent(operation.Today) && operation.Catalogs.RoleTypes.GetValueOrDefault(r.RoleTypeCode) is { AllowsBusinessUnits: true });

    private static string? CheckBusinessUnit(bool? isActive) => isActive switch
    {
        null => PartyBusinessUnitErrors.BusinessUnitUnknown,
        false => PartyBusinessUnitErrors.BusinessUnitInactive,
        true => null,
    };

    private static string? CheckEndRequired(PartyRole? role, DateOnly? validTo) =>
        role?.Validity.To is not null && validTo is null ? PartyBusinessUnitErrors.Validation.ValidToRequired : null;

    /// <summary>422: dentro de la vigencia del rol (<c>INV-PTY-29</c>). Que no haya rol es un 409 posterior.</summary>
    private static string? CheckWithinRole(PartyRole? role, Validity validity)
    {
        if (role is null)
        {
            return null;
        }

        var outlives = role.Validity.To is { } end && (validity.To is null || validity.To > end);
        return validity.From < role.Validity.From || outlives ? PartyBusinessUnitErrors.ValidityOutsideRole : null;
    }

    private string? CheckNotEnded(BusinessUnitAssignment assignment) =>
        CheckWritable() ?? (CanTransitionTo(assignment.Status, AssignmentStatus.Ended) ? null : PartyBusinessUnitErrors.Ended);

    private string? CheckCanAdd(BusinessUnitAssignment assignment, PartyOperation operation) =>
        CheckActive() ?? (EnablingRole(operation)?.Id == assignment.RoleId ? null : PartyBusinessUnitErrors.RoleRequired);

    private string? CheckAssignmentOverlap(Guid? id, string businessUnitCode, Validity validity) =>
        _assignments.Exists(a => a.Id != id && a.Clashes(businessUnitCode, validity)) ? PartyBusinessUnitErrors.Overlap : null;
}

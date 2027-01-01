namespace Mdm.Domain.Parties;

/// <content>Roles (P-12 a P-15) y clasificaciones (P-30 y P-31).</content>
public sealed partial class Party
{
    public PartyRole? FindRole(Guid id) => _roles.Find(r => r.Id == id);

    public PartyClassification? FindClassification(Guid id) => _classifications.Find(c => c.Id == id);

    /// <summary>¿Es hoy una empresa del grupo utilizable? Organización activa con ese rol vigente (D-080).</summary>
    public bool IsCurrentCompany(DateOnly day) =>
        Type == PartyType.ORGANIZATION
        && Status == PartyStatus.Active
        && _roles.Exists(r => r.RoleTypeCode == RoleType.InternalCompany && r.IsCurrent(day));

    /// <summary>Asigna un rol, para todo el tenant o para una empresa del grupo.</summary>
    public Result<Guid> AssignRole(NewRole role, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(role);
        ArgumentNullException.ThrowIfNull(operation);
        var error = RoleAssignment.Create(role).FirstErrorCode()
            ?? CheckRoleValue(role, operation)
            ?? CheckActive()
            ?? CheckRoleState(role, operation);
        return Write(operation, error, () => AddRole(role));
    }

    public Result SuspendRole(Guid id, PartyOperation operation) =>
        ChangeRole(
            id,
            operation,
            role => CheckWritable() ?? CheckTransition(role, PartyRoleStatus.Suspended, PartyErrors.RoleAlreadySuspended),
            role => role with { Status = PartyRoleStatus.Suspended });

    public Result ActivateRole(Guid id, PartyOperation operation) =>
        ChangeRole(
            id,
            operation,
            role => CheckActive() ?? CheckTransition(role, PartyRoleStatus.Active, PartyErrors.RoleAlreadyActive),
            role => role with { Status = PartyRoleStatus.Active });

    /// <summary>Termina el rol en esa fecha, y con él las unidades de negocio que habilitaba. Es terminal: para retomarlo se asigna otro.</summary>
    public Result TerminateRole(Guid id, DateOnly validTo, PartyOperation operation)
    {
        var role = FindRole(id);
        if (role is null)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        var ended = role.Validity with { To = validTo };
        return Write(
            operation,
            ValidityPeriod.Create(ended).FirstErrorCode() ?? CheckWritable() ?? CheckTransition(role, PartyRoleStatus.Terminated, PartyErrors.RoleTerminated),
            () =>
            {
                Replace(_roles, role, role with { Status = PartyRoleStatus.Terminated, Validity = ended });
                EndAssignmentsOf(id, validTo, operation);
            });
    }

    /// <summary>
    /// Clasifica la Party. Si ya hay una vigente en el esquema y se pide reemplazarla, termina el día anterior, o se corrige si
    /// empieza el mismo día. Una que empieza después nunca se reemplaza (<c>INV-PTY-35</c>).
    /// </summary>
    public Result<Guid> Classify(NewClassification data, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        var candidate = new Validity(data.ValidFrom, null);
        var clashes = _classifications.FindAll(c => c.SchemeCode == data.SchemeCode && c.Validity.Overlaps(candidate));
        var replaceable = clashes.Count == 0 || (data.ReplacesCurrent && clashes.Count == 1 && clashes[0].Validity.From <= data.ValidFrom);
        var error = ClassificationAssignment.Create(data).FirstErrorCode()
            ?? CheckClassificationValue(data, operation.Catalogs)
            ?? CheckWritable()
            ?? (replaceable ? null : PartyErrors.ClassificationOverlap);
        return Write(operation, error, () => PlaceClassification(data, clashes.FirstOrDefault()));
    }

    public Result EndClassification(Guid id, DateOnly validTo, PartyOperation operation)
    {
        var classification = FindClassification(id);
        if (classification is null)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        var ended = classification.Validity with { To = validTo };
        return Write(
            operation,
            ValidityPeriod.Create(ended).FirstErrorCode()
                ?? CheckWritable()
                ?? (classification.Validity.To is null ? null : PartyErrors.ClassificationAlreadyEnded),
            () => Replace(_classifications, classification, classification with { Validity = ended }));
    }

    private Guid PlaceClassification(NewClassification data, PartyClassification? clash)
    {
        if (clash is not null && clash.Validity.From == data.ValidFrom)
        {
            Replace(_classifications, clash, clash with { Value = data.Value, Validity = new Validity(data.ValidFrom, null) });
            return clash.Id;
        }

        if (clash is not null)
        {
            Replace(_classifications, clash, clash with { Validity = clash.Validity with { To = data.ValidFrom.AddDays(-1) } });
        }

        var added = new PartyClassification(Guid.NewGuid(), data.SchemeCode, data.Value, new Validity(data.ValidFrom, null));
        _classifications.Add(added);
        return added.Id;
    }

    private static string? CheckClassificationValue(NewClassification data, PartyCatalogs catalogs)
    {
        if (!catalogs.Classifications.TryGetValue(data.SchemeCode, out var values))
        {
            return PartyErrors.ClassificationSchemeUnknown;
        }

        return values.Contains(data.Value) ? null : PartyErrors.ClassificationValueUnknown;
    }

    private Guid AddRole(NewRole role)
    {
        var added = new PartyRole(Guid.NewGuid(), role.RoleTypeCode, PartyRoleStatus.Active, role.Validity, role.CompanyPartyId);
        _roles.Add(added);
        return added.Id;
    }

    /// <summary>422: tipo del catálogo admitido para la Party y empresa válida (<c>INV-PTY-34</c>).</summary>
    private string? CheckRoleValue(NewRole role, PartyOperation operation)
    {
        if (!operation.Catalogs.RoleTypes.TryGetValue(role.RoleTypeCode, out var type))
        {
            return PartyErrors.RoleTypeUnknown;
        }

        if (!type.AllowedTypes.Contains(Type))
        {
            return PartyErrors.RoleTypeNotAllowed;
        }

        if (role.CompanyPartyId is not { } company)
        {
            return null;
        }

        if (type.Code == RoleType.InternalCompany)
        {
            return PartyErrors.RoleCompanyNotAllowed;
        }

        return company != PartyId && operation.Facts.InternalCompanies.Contains(company) ? null : PartyErrors.RoleCompanyInvalid;
    }

    /// <summary>409: tipo activo, identificador fiscal si lo pide y sin solape (<c>INV-PTY-05</c>, <c>INV-PTY-06</c>).</summary>
    private string? CheckRoleState(NewRole role, PartyOperation operation)
    {
        var type = operation.Catalogs.RoleTypes[role.RoleTypeCode];
        if (!type.IsActive)
        {
            return PartyErrors.RoleTypeInactive;
        }

        if (type.RequiresFiscalIdentifier && !HasFiscal(operation))
        {
            return PartyErrors.RoleFiscalRequired;
        }

        return _roles.Exists(r => r.Clashes(role)) ? PartyErrors.RoleOverlap : null;
    }

    private string? CheckTransition(PartyRole role, PartyRoleStatus target, string repeated)
    {
        if (CanTransitionTo(role.Status, target))
        {
            return null;
        }

        return role.Status == PartyRoleStatus.Terminated ? PartyErrors.RoleTerminated : repeated;
    }

#pragma warning disable S107 // Un cambio de rol son cuatro piezas: cuál, quién, si se puede y en qué queda.
    private Result ChangeRole(Guid id, PartyOperation operation, Func<PartyRole, string?> check, Func<PartyRole, PartyRole> change)
#pragma warning restore S107
    {
        var role = FindRole(id);
        return role is null
            ? Result.Failure(PartyErrors.NotFound)
            : Write(operation, check(role), () => Replace(_roles, role, change(role)));
    }
}

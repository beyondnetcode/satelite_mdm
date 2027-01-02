namespace Mdm.Domain.Services;

/// <content>Usos (S-13 a S-17) y tratamientos tributarios (S-18 a S-20).</content>
public sealed partial class Service
{
    public ServiceUsage? FindUsage(UsageKind kind) => Usages.FirstOrDefault(u => u.Kind == kind);

    /// <summary>S-13: añade el uso que falta. En un servicio publicado, con su tratamiento: nunca un uso abierto sin tributación.</summary>
    public Result AddUsage(NewUsage usage, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(usage);
        ArgumentNullException.ThrowIfNull(operation);
        var error = CheckForm(usage)
            ?? CheckApprover(operation.CanApprove)
            ?? CheckKnown(usage, operation.Catalogs)
            ?? CheckEditable()
            ?? (FindUsage(usage.Kind) is null ? null : ServiceErrors.UsageDuplicate)
            ?? CheckOffered(usage, operation.Catalogs);
        var added = Build(usage, IsLive);
        if (error is null && IsUntaxed(added, operation.Today))
        {
            return Unmet([ActivationRequirements.TreatmentMissing], [usage.Kind]);
        }

        return Write(operation, error, () =>
        {
            SetProps(Props with { Usages = [.. Usages, added] });
            return [.. EventsOf(added)];
        });
    }

    /// <summary>S-14: el tipo de rol que se exige al proveedor; nulo, ninguno.</summary>
    public Result ChangeSupplierRole(UsageKind kind, string? roleTypeCode, ServiceOperation operation) => ChangeUsage(
        kind,
        operation,
        _ => CheckApprover(operation.CanApprove)
            ?? CheckSupplierRoleKnown(kind, roleTypeCode, operation.Catalogs)
            ?? CheckEditable()
            ?? CheckSupplierRoleOffered(roleTypeCode, operation.Catalogs),
        usage => usage.SupplierRoleTypeCode == roleTypeCode
            ? (usage, [])
            : (usage with { SupplierRoleTypeCode = roleTypeCode }, [Event(ServiceEventTypes.UsageChanged, new() { Usage = kind })]));

    /// <summary>S-15: retira un uso que nunca estuvo activo. Uno que lo estuvo se bloquea, y el último no se retira.</summary>
    public Result RemoveUsage(UsageKind kind, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        if (FindUsage(kind) is not { } usage)
        {
            return Result.Failure(ServiceErrors.NotFound);
        }

        var error = CheckApprover(operation.CanApprove)
            ?? CheckEditable()
            ?? (usage.EverActivated ? ServiceErrors.UsageWasActivated : null)
            ?? (Usages.Count == 1 ? ServiceErrors.UsageLastOne : null);
        return Write(operation, error, () =>
        {
            SetProps(Props with { Usages = [.. Usages.Where(u => u != usage)] });
            return [Event(ServiceEventTypes.UsageRemoved, new() { Usage = kind })];
        });
    }

    /// <summary>S-16: cierra un uso sin tocar el otro.</summary>
    public Result BlockUsage(UsageKind kind, string? reason, ServiceOperation operation) => ChangeUsage(
        kind,
        operation,
        usage => CheckEditable() ?? (CanTransitionTo(usage.Status, UsageStatus.Blocked) ? null : ServiceErrors.UsageAlreadyBlocked),
        usage => (usage with { Status = UsageStatus.Blocked }, [Event(ServiceEventTypes.UsageBlocked, new() { Usage = kind, Reason = reason })]));

    /// <summary>
    /// S-17: lo vuelve a abrir. En un servicio publicado pide su tratamiento, como al añadirlo, y ya no se podrá retirar. Si es la primera vez que se
    /// publica, pide además que sus códigos tributarios se ofrezcan, como la activación (D-129); uno que ya se publicó los conserva.
    /// </summary>
    public Result UnblockUsage(UsageKind kind, string? reason, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        string? Check(ServiceUsage usage) =>
            CheckEditable() ?? (CanTransitionTo(usage.Status, UsageStatus.Open) ? null : ServiceErrors.UsageNotBlocked);
        if (FindUsage(kind) is { } blocked && Check(blocked) is null && UnmetToOpen(blocked, operation) is { Count: > 0 } unmet)
        {
            return Unmet(unmet, [kind]);
        }

        return ChangeUsage(kind, operation, Check, usage => (
            usage with { Status = UsageStatus.Open, EverActivated = usage.EverActivated || IsLive },
            [Event(ServiceEventTypes.UsageUnblocked, new() { Usage = kind, Reason = reason })]));
    }

    /// <summary>S-18: añade un tratamiento. En un uso, los de un mismo país no se solapan (<c>INV-SRV-04</c>).</summary>
    public Result<Guid> AddTreatment(UsageKind kind, TreatmentData data, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        var added = new TaxTreatment(Guid.NewGuid(), data);
        var written = ChangeUsage(
            kind,
            operation,
            usage => TaxTreatmentTerms.Create(data).FirstErrorCode()
                ?? CheckApprover(operation.CanApprove)
                ?? CheckKnown(data, operation.Catalogs)
                ?? CheckEditable()
                ?? CheckTreatmentsOffered([data], usage.Treatments, operation.Catalogs),
            usage => (usage with { Treatments = [.. usage.Treatments, added] }, [Event(ServiceEventTypes.TreatmentSet, new() { Usage = kind, TreatmentId = added.Id })]));
        return written.IsFailure ? Result<Guid>.Failure(written) : Result<Guid>.Success(added.Id);
    }

    /// <summary>S-19: vence un tratamiento. En un servicio publicado, un uso abierto conserva siempre alguno el día que cuenta.</summary>
    public Result EndTreatment(TreatmentRef target, TreatmentEnd end, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(target);
        ArgumentNullException.ThrowIfNull(end);
        ArgumentNullException.ThrowIfNull(operation);
        return ChangeTreatment(
            target,
            operation,
            (usage, treatment) => CheckEndDate(treatment, end.ValidTo, operation.Today)
                ?? CheckApprover(operation.CanApprove)
                ?? CheckEditable()
                ?? (IsEnded(treatment, operation.Today) ? ServiceErrors.TreatmentAlreadyEnded : null)
                ?? CheckLastCurrent((usage, treatment), end.ValidTo, operation.Today),
            (usage, treatment) => (
                [.. usage.Treatments.Select(t => t == treatment ? Ended(t, end.ValidTo) : t)],
                Event(ServiceEventTypes.TreatmentEnded, new() { Usage = target.Kind, TreatmentId = target.TreatmentId, Reason = end.Reason })));
    }

    /// <summary>S-20: borra un tratamiento del borrador, que nunca se publicó.</summary>
    public Result RemoveTreatment(TreatmentRef target, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(target);
        return ChangeTreatment(
            target,
            operation,
            (_, _) => CheckNotTerminal() ?? (Status == ServiceStatus.Draft ? CheckEditable() : ServiceErrors.NotDraft),
            (usage, treatment) => (
                [.. usage.Treatments.Where(t => t != treatment)],
                Event(ServiceEventTypes.TreatmentRemoved, new() { Usage = target.Kind, TreatmentId = target.TreatmentId })));
    }

    /// <summary>
    /// 400: el fin no es anterior al inicio ni alarga lo que ya tenía fin. Uno que ya venció no se mide por la segunda regla: la respuesta es que ya
    /// venció.
    /// </summary>
    public static string? CheckEndDate(TaxTreatment treatment, DateOnly validTo, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(treatment);
        var error = ValidityPeriod.Create(treatment.Data.Validity with { To = validTo }).FirstErrorCode();
        return error ?? (!IsEnded(treatment, today) && validTo > treatment.Data.Validity.To ? Parties.PartyErrors.Validation.ValidToAfterCurrentValidTo : null);
    }

    private static bool IsEnded(TaxTreatment treatment, DateOnly today) => treatment.Data.Validity.To < today;

    private static TaxTreatment Ended(TaxTreatment treatment, DateOnly validTo) =>
        treatment with { Data = treatment.Data with { Validity = treatment.Data.Validity with { To = validTo } } };

    /// <summary>El día en que un servicio que se activa o ya publicado necesita tributación: hoy, o su inicio si aún no empezó.</summary>
    private DateOnly TaxDay(DateOnly today) => Data.ValidFrom is { } from && from > today ? from : today;

    /// <summary>¿Quedaría abierto sin tributación en un servicio publicado?</summary>
    private bool IsUntaxed(ServiceUsage usage, DateOnly today) => IsLive && !usage.HasTreatmentOn(TaxDay(today));

    /// <summary>Lo que le falta a un uso bloqueado para abrirse. En un borrador, nada: lo comprueba la activación.</summary>
    private List<string> UnmetToOpen(ServiceUsage usage, ServiceOperation operation)
    {
        var isFirstPublication = IsLive && !usage.EverActivated;
        (bool Unmet, string Name)[] rules =
        [
            (IsUntaxed(usage, operation.Today), ActivationRequirements.TreatmentMissing),
            (isFirstPublication && UsesWithdrawnCode(usage, TaxDay(operation.Today), operation.Catalogs), ActivationRequirements.TaxCodeInactive),
        ];
        return [.. rules.Where(r => r.Unmet).Select(r => r.Name)];
    }

    private string? CheckLastCurrent((ServiceUsage Usage, TaxTreatment Treatment) target, DateOnly validTo, DateOnly today)
    {
        var (usage, treatment) = target;
        var day = TaxDay(today);
        if (!IsLive || usage.Status != UsageStatus.Open || Ended(treatment, validTo).IsCurrent(day))
        {
            return null;
        }

        return usage.Treatments.Any(t => t != treatment && t.IsCurrent(day)) ? null : ServiceErrors.TreatmentLastCurrent;
    }

#pragma warning disable S107 // Un cambio de uso son cuatro piezas: cuál, quién, si se puede y en qué queda.
    private Result ChangeUsage(
        UsageKind kind, ServiceOperation operation, Func<ServiceUsage, string?> check, Func<ServiceUsage, (ServiceUsage Usage, IReadOnlyList<PendingEvent> Events)> change)
#pragma warning restore S107
    {
        if (FindUsage(kind) is not { } usage)
        {
            return Result.Failure(ServiceErrors.NotFound);
        }

        return Write(operation, check(usage), () =>
        {
            var (changed, events) = change(usage);
            SetProps(Props with { Usages = [.. Usages.Select(u => u == usage ? changed : u)] });
            return events;
        });
    }

#pragma warning disable S107 // Las mismas cuatro piezas, para un tratamiento de un uso.
    private Result ChangeTreatment(
        TreatmentRef target,
        ServiceOperation operation,
        Func<ServiceUsage, TaxTreatment, string?> check,
        Func<ServiceUsage, TaxTreatment, (IReadOnlyList<TaxTreatment> Treatments, PendingEvent Event)> change)
#pragma warning restore S107
    {
        if (FindUsage(target.Kind)?.FindTreatment(target.TreatmentId) is not { } treatment)
        {
            return Result.Failure(ServiceErrors.NotFound);
        }

        return ChangeUsage(target.Kind, operation, usage => check(usage, treatment), usage =>
        {
            var (treatments, happened) = change(usage, treatment);
            return (usage with { Treatments = treatments }, [happened]);
        });
    }

    /// <summary>400: el largo de sus textos, cuántos tratamientos trae y la forma de cada uno.</summary>
    public static string? CheckForm(NewUsage usage)
    {
        ArgumentNullException.ThrowIfNull(usage);
        if (usage.Treatments.Count > ServiceUsage.MaxTreatmentsPerRequest)
        {
            return ServiceErrors.Validation.TreatmentsTooMany;
        }

        return usage.SupplierRoleTypeCode?.Length > TextRule.CatalogCodeMaxLength
            ? ServiceErrors.Validation.SupplierRoleTooLong
            : FirstError(usage.Treatments, t => TaxTreatmentTerms.Create(t).FirstErrorCode());
    }

    /// <summary>422: el rol del proveedor y los códigos tributarios existen.</summary>
    private static string? CheckKnown(NewUsage usage, ServiceCatalogs catalogs) =>
        CheckSupplierRoleKnown(usage.Kind, usage.SupplierRoleTypeCode, catalogs)
        ?? FirstError(usage.Treatments, t => CheckKnown(t, catalogs));

    /// <summary><c>INV-SRV-05</c>: el país tiene catálogo tributario y los códigos son de ese país.</summary>
    private static string? CheckKnown(TreatmentData data, ServiceCatalogs catalogs)
    {
        var country = data.CountryCode;
        if (!catalogs.Affectations.Values.Any(a => a.CountryCode == country))
        {
            return ServiceErrors.CountryUnsupported;
        }

        if (catalogs.Affectations.GetValueOrDefault(data.AffectationCode)?.CountryCode != country)
        {
            return ServiceErrors.AffectationUnknown;
        }

        return data.DetractionCode is { } detraction && catalogs.Detractions.GetValueOrDefault(detraction)?.CountryCode != country
            ? ServiceErrors.DetractionUnknown
            : null;
    }

    /// <summary><c>INV-SRV-06</c>: el tipo de rol que se exige al proveedor solo tiene sentido en la compra.</summary>
    private static string? CheckSupplierRoleKnown(UsageKind kind, string? code, ServiceCatalogs catalogs)
    {
        if (code is null)
        {
            return null;
        }

        if (kind != UsageKind.PURCHASE)
        {
            return ServiceErrors.SupplierRoleOnlyPurchase;
        }

        return catalogs.RoleTypes.ContainsKey(code) ? null : ServiceErrors.SupplierRoleUnknown;
    }

    /// <summary>409: lo que se asigna se ofrece, y los tratamientos no se pisan.</summary>
    private static string? CheckOffered(NewUsage usage, ServiceCatalogs catalogs) =>
        CheckSupplierRoleOffered(usage.SupplierRoleTypeCode, catalogs) ?? CheckTreatmentsOffered(usage.Treatments, [], catalogs);

    private static string? CheckSupplierRoleOffered(string? code, ServiceCatalogs catalogs) =>
        code is null || catalogs.RoleTypes[code] ? null : ServiceErrors.SupplierRoleInactive;

    private static string? CheckTreatmentsOffered(IReadOnlyList<TreatmentData> added, IReadOnlyList<TaxTreatment> existing, ServiceCatalogs catalogs)
    {
        var placed = existing.Select(t => t.Data).ToList();
        foreach (var data in added)
        {
            if (!catalogs.Affectations[data.AffectationCode].IsActive)
            {
                return ServiceErrors.AffectationInactive;
            }

            if (data.DetractionCode is { } detraction && !catalogs.Detractions[detraction].IsActive)
            {
                return ServiceErrors.DetractionInactive;
            }

            if (placed.Exists(p => p.CountryCode == data.CountryCode && p.Validity.Overlaps(data.Validity)))
            {
                return ServiceErrors.TreatmentOverlap;
            }

            placed.Add(data);
        }

        return null;
    }

    private static ServiceUsage Build(NewUsage usage, bool everActivated) => new(usage.Kind, UsageStatus.Open, usage.SupplierRoleTypeCode, everActivated)
    {
        Treatments = [.. usage.Treatments.Select(t => new TaxTreatment(Guid.NewGuid(), t))],
    };

    private static IEnumerable<PendingEvent> EventsOf(ServiceUsage usage) =>
        usage.Treatments.Select(t => Event(ServiceEventTypes.TreatmentSet, new() { Usage = usage.Kind, TreatmentId = t.Id }))
            .Prepend(Event(ServiceEventTypes.UsageEnabled, new() { Usage = usage.Kind }));
}

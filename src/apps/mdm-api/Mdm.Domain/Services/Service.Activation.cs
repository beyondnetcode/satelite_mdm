namespace Mdm.Domain.Services;

/// <summary>Lo que le falta a un servicio para activarse, con los nombres del contrato (<c>unmetRequirements</c>).</summary>
public static class ActivationRequirements
{
    public const string ValidFromMissing = "valid_from_missing";
    public const string CategoryInactive = "category_inactive";
    public const string UnitInactive = "unit_of_measure_inactive";
    public const string NoOpenUsage = "no_open_usage";
    public const string TreatmentMissing = "usage_tax_treatment_missing";
    public const string TaxCodeInactive = "tax_code_inactive";
}

/// <content>La activación con un segundo usuario (S-06 a S-09, ADR-0267 D7).</content>
public sealed partial class Service
{
    /// <summary>S-06: pide la activación. El borrador queda congelado hasta que se decide o se retira.</summary>
    public Result RequestActivation(string? comment, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        var error = CheckNotTerminal() ?? (Status == ServiceStatus.Draft ? CheckEditable() : ServiceErrors.NotDraft);
        return WriteIfReady(operation, error, () =>
        {
            SetProps(Props with { Request = new ActivationRequest(operation.Actor.GetValue(), operation.Now, comment) });
            return [Event(ServiceEventTypes.ActivationRequested, new() { Comment = comment })];
        });
    }

    /// <summary>S-07: retira la solicitud; el borrador vuelve a poder editarse.</summary>
    public Result WithdrawActivation(string? reason, ServiceOperation operation) =>
        Write(operation, CheckRequested(), () => Dismiss(ServiceEventTypes.ActivationWithdrawn, reason));

    /// <summary>S-09: la rechaza, con su motivo; el servicio sigue en borrador.</summary>
    public Result RejectActivation(string reason, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        return Write(operation, CheckSecondUser(operation.Actor) ?? CheckRequested(), () => Dismiss(ServiceEventTypes.ActivationRejected, reason));
    }

    /// <summary>S-08: Draft → Active. Los requisitos se comprueban otra vez: un catálogo pudo desactivarse entretanto, y la solicitud sigue pendiente.</summary>
    public Result ApproveActivation(string? comment, ServiceOperation operation)
    {
        ArgumentNullException.ThrowIfNull(operation);
        return WriteIfReady(operation, CheckSecondUser(operation.Actor) ?? CheckRequested(), () =>
        {
            SetProps(Props with
            {
                Status = ServiceStatus.Active,
                Activation = new FirstActivation(operation.Now, operation.Actor.GetValue(), Request!.RequestedBy),
                Request = null,
                Usages = [.. Usages.Select(u => u.Status == UsageStatus.Open ? u with { EverActivated = true } : u)],
            });
            return [Event(ServiceEventTypes.Activated, new() { Comment = comment })];
        });
    }

    /// <summary>
    /// 403: ni quien dio de alta el servicio, ni quien lo editó en borrador, ni quien pidió activarlo lo aprueba o lo rechaza (D-129). Retirar la
    /// solicitud o rechazarla no es editar, y volver a pedirla no borra a quien ya había editado.
    /// </summary>
    public string? CheckSecondUser(ActorId actor)
    {
        ArgumentNullException.ThrowIfNull(actor);
        var id = actor.GetValue();
        return id == Audit.GetValue().CreatedBy || id == Request?.RequestedBy || HasEdited(id) ? ServiceErrors.SelfApproval : null;
    }

    private bool HasEdited(string actor) =>
        Props.DraftEditors.Contains(actor) || _events.Exists(e => e.Actor == actor && ServiceEventTypes.IsEdit(e.Type));

    private string? CheckRequested() => CheckNotTerminal() ?? (Request is null ? ServiceErrors.ActivationNotRequested : null);

    private List<PendingEvent> Dismiss(string type, string? reason)
    {
        SetProps(Props with { Request = null });
        return [Event(type, new() { Reason = reason })];
    }

    /// <summary>Como <see cref="Write"/>, si el servicio cumple los requisitos de activación (<c>INV-SRV-03</c>).</summary>
    private Result WriteIfReady(ServiceOperation operation, string? error, Func<IReadOnlyList<PendingEvent>> apply)
    {
        var (requirements, kinds) = UnmetRequirements(operation);
        return error is null && requirements.Count > 0 ? Unmet(requirements, kinds) : Write(operation, error, apply);
    }

    /// <summary>
    /// Inicio, categoría y unidad que se ofrecen, un uso abierto y, en cada uno, un tratamiento vigente el día que cuenta, del país que sea (D-097); y
    /// ningún código tributario desactivado de ahí en adelante. Ese día es el de S-13, S-17 y S-19: un servicio no se usa antes de activarse (D-129).
    /// </summary>
    private (List<string> Requirements, List<UsageKind> Kinds) UnmetRequirements(ServiceOperation operation)
    {
        var (day, catalogs) = (TaxDay(operation.Today), operation.Catalogs);
        var open = Usages.Where(u => u.Status == UsageStatus.Open).ToList();
        var untaxed = open.Where(u => !u.HasTreatmentOn(day)).Select(u => u.Kind).ToList();
        (bool Unmet, string Name)[] rules =
        [
            (Data.ValidFrom is null, ActivationRequirements.ValidFromMissing),
            (!catalogs.Categories.GetValueOrDefault(Data.CategoryCode), ActivationRequirements.CategoryInactive),
            (!catalogs.Units.GetValueOrDefault(Data.UnitOfMeasureCode), ActivationRequirements.UnitInactive),
            (open.Count == 0, ActivationRequirements.NoOpenUsage),
            (untaxed.Count > 0, ActivationRequirements.TreatmentMissing),
            (Usages.Any(u => UsesWithdrawnCode(u, day, catalogs)), ActivationRequirements.TaxCodeInactive),
        ];
        return ([.. rules.Where(r => r.Unmet).Select(r => r.Name)], untaxed);
    }

    /// <summary>¿Tiene, ese día o después, un tratamiento con un código que ya no se ofrece?</summary>
    private static bool UsesWithdrawnCode(ServiceUsage usage, DateOnly day, ServiceCatalogs catalogs) =>
        usage.Treatments.Any(t => !IsEnded(t, day) && !IsOffered(t.Data, catalogs));

    private static bool IsOffered(TreatmentData data, ServiceCatalogs catalogs) =>
        catalogs.Affectations.GetValueOrDefault(data.AffectationCode) is { IsActive: true }
        && (data.DetractionCode is null || catalogs.Detractions.GetValueOrDefault(data.DetractionCode) is { IsActive: true });

    private static Result Unmet(IReadOnlyList<string> requirements, IReadOnlyList<UsageKind> kinds) => Result.Failure(
        ServiceErrors.RequirementsUnmet,
        [new("unmetRequirements", requirements), new("usageKinds", kinds.Select(k => k.Name).ToArray())]);
}

namespace Mdm.Domain.Services;

/// <summary>
/// Los datos que describen el servicio. Sin precio, moneda ni cuenta contable: no son del maestro (ADR-0267 D3 y D4). Las fechas pueden
/// faltar mientras es borrador.
/// </summary>
public sealed record ServiceData(string Name, string CategoryCode, string UnitOfMeasureCode)
{
    public const int MaxInvoiceDescription = 250;

    public string? InvoiceDescription { get; init; }

    public string? AdditionalDataProfileCode { get; init; }

    /// <summary>¿Puede usarse como servicio integral logístico?</summary>
    public bool IsIntegrated { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }
}

/// <summary>Cómo tributa un uso en un país: su tipo de afectación y, si la tiene, su detracción. La tasa no se guarda aquí.</summary>
public sealed record TreatmentData(string CountryCode, string AffectationCode, string? DetractionCode, Validity Validity);

/// <summary>Un tratamiento del servicio. No se edita: se vence y se añade otro.</summary>
public sealed record TaxTreatment(Guid Id, TreatmentData Data)
{
    public bool IsCurrent(DateOnly day) => Data.Validity.Includes(day);
}

/// <summary>Un uso del servicio. <c>EverActivated</c>: estuvo abierto en un servicio activo, así que se bloquea y no se retira.</summary>
public sealed record ServiceUsage(UsageKind Kind, UsageStatus Status, string? SupplierRoleTypeCode, bool EverActivated)
{
    /// <summary>Tratamientos de un uso que caben en una sola petición.</summary>
    public const int MaxTreatmentsPerRequest = 10;

    public IReadOnlyList<TaxTreatment> Treatments { get; init; } = [];

    /// <summary>Con qué empresas y unidades se usa, también las terminadas.</summary>
    public IReadOnlyList<UsageAssignment> Assignments { get; init; } = [];

    public UsageAssignment? FindAssignment(Guid id) => Assignments.FirstOrDefault(a => a.Id == id);

    public TaxTreatment? FindTreatment(Guid id) => Treatments.FirstOrDefault(t => t.Id == id);

    public bool HasTreatmentOn(DateOnly day) => Treatments.Any(t => t.IsCurrent(day));
}

/// <summary>Uso que llega en un alta.</summary>
public sealed record NewUsage(UsageKind Kind, string? SupplierRoleTypeCode, IReadOnlyList<TreatmentData> Treatments);

/// <summary>Datos de alta de un servicio.</summary>
public sealed record NewService(ServiceCode Code, ServiceData Data, IReadOnlyList<NewUsage> Usages);

/// <summary>Solicitud de activación pendiente: el servicio sigue en borrador, congelado.</summary>
public sealed record ActivationRequest(string RequestedBy, DateTimeOffset RequestedAt, string? Comment);

/// <summary>La primera activación: cuándo, quién la aprobó y quién la había pedido.</summary>
public sealed record FirstActivation(DateTimeOffset At, string ApprovedBy, string RequestedBy);

/// <summary>A qué se refiere un evento, además de al servicio.</summary>
public sealed record ServiceEventDetail
{
    public static readonly ServiceEventDetail None = new();

    public string? Reason { get; init; }

    public string? Comment { get; init; }

    public UsageKind? Usage { get; init; }

    public Guid? TreatmentId { get; init; }
}

/// <summary>Un asiento del historial del servicio. Su versión es su número de orden: cada evento sube la del servicio en uno.</summary>
public sealed record ServiceEvent(string Type, long Version, DateTimeOffset OccurredAt, string Actor)
{
    public ServiceEventDetail Detail { get; init; } = ServiceEventDetail.None;
}

/// <summary>Nombres de los eventos del historial (API-MDM-004 §9). Son contrato: se añaden, no se renombran.</summary>
public static class ServiceEventTypes
{
    public const string Drafted = "ServiceDrafted";
    public const string Renamed = "ServiceRenamed";
    public const string DescriptionChanged = "ServiceDescriptionChanged";
    public const string CategoryChanged = "ServiceCategoryChanged";
    public const string UnitChanged = "ServiceUnitOfMeasureChanged";
    public const string ProfileChanged = "ServiceAdditionalDataProfileChanged";
    public const string Changed = "ServiceChanged";
    public const string ValidityChanged = "ServiceValidityChanged";
    public const string Discarded = "ServiceDiscarded";
    public const string ActivationRequested = "ServiceActivationRequested";
    public const string ActivationWithdrawn = "ServiceActivationRequestWithdrawn";
    public const string ActivationRejected = "ServiceActivationRejected";
    public const string Activated = "ServiceActivated";
    public const string Blocked = "ServiceBlocked";
    public const string Unblocked = "ServiceUnblocked";
    public const string Discontinued = "ServiceDiscontinued";
    public const string UsageEnabled = "ServiceUsageEnabled";
    public const string UsageChanged = "ServiceUsageChanged";
    public const string UsageRemoved = "ServiceUsageRemoved";
    public const string UsageBlocked = "ServiceUsageBlocked";
    public const string UsageUnblocked = "ServiceUsageUnblocked";
    public const string TreatmentSet = "ServiceTaxTreatmentSet";
    public const string TreatmentEnded = "ServiceTaxTreatmentEnded";
    public const string TreatmentRemoved = "ServiceTaxTreatmentRemoved";
    public const string AssignmentAdded = "ServiceUsageAssigned";
    public const string AssignmentEnded = "ServiceUsageAssignmentEnded";

    /// <summary>
    /// Los que no cuentan como editar el borrador: el alta, que ya se sabe de quién es; los pasos de la propia solicitud, y las empresas asociadas, que
    /// no forman parte de lo que se aprueba (D-129).
    /// </summary>
    public static readonly IReadOnlyList<string> NotEdits =
        [Drafted, ActivationRequested, ActivationWithdrawn, ActivationRejected, AssignmentAdded, AssignmentEnded];

    public static bool IsEdit(string type) => !NotEdits.Contains(type);
}

/// <summary>Qué tratamiento de qué uso.</summary>
public sealed record TreatmentRef(UsageKind Kind, Guid TreatmentId);

/// <summary>Hasta cuándo rige un tratamiento que se vence, y por qué.</summary>
public sealed record TreatmentEnd(DateOnly ValidTo, string? Reason);

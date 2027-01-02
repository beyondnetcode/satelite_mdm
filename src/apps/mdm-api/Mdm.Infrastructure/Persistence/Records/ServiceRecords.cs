namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>
/// Fila de <c>mdm.Services</c> (D-111). Como en Party, el tenant va en cada fila, también en las partes: el código es único por tenant y las claves
/// foráneas compuestas impiden apuntar al servicio de otro.
/// </summary>
public sealed class ServiceRecord : AuditedRecord, ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string? InvoiceDescription { get; set; }

    public string CategoryCode { get; set; } = string.Empty;

    public string UnitOfMeasureCode { get; set; } = string.Empty;

    public string? AdditionalDataProfileCode { get; set; }

    public bool IsIntegratedLogisticsService { get; set; }

    public DateOnly? ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public byte StatusId { get; set; }

    /// <summary>La solicitud de activación pendiente; nulo si no hay.</summary>
    public string? ActivationPendingBy { get; set; }

    public DateTimeOffset? ActivationPendingAt { get; set; }

    public string? ActivationPendingComment { get; set; }

    public DateTimeOffset? FirstActivatedAt { get; set; }

    /// <summary>Quién aprobó la primera activación.</summary>
    public string? ActivatedBy { get; set; }

    /// <summary>Quién había pedido la que se aprobó.</summary>
    public string? ActivationRequestedBy { get; set; }

    public long Version { get; set; }

    public List<ServiceUsageRecord> Usages { get; set; } = [];
}

/// <summary>Fila de <c>mdm.ServiceUsages</c>: uno por clase.</summary>
public sealed class ServiceUsageRecord : ITenantOwnedRecord
{
    public Guid ServiceId { get; set; }

    public byte KindId { get; set; }

    /// <summary>Cómo lo nombra el evento del servicio (<c>mdm.service.state</c>); dentro de MDM basta su clase.</summary>
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public byte StatusId { get; set; }

    public string? RequiredSupplierRoleTypeCode { get; set; }

    public bool EverActivated { get; set; }

    public List<ServiceTaxTreatmentRecord> TaxTreatments { get; set; } = [];

    public List<ServiceUsageAssignmentRecord> Assignments { get; set; } = [];
}

/// <summary>Fila de <c>mdm.ServiceUsageAssignments</c>: una empresa y una de sus unidades de negocio en las que se usa.</summary>
public sealed class ServiceUsageAssignmentRecord : ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public Guid ServiceId { get; set; }

    public byte KindId { get; set; }

    public Guid PartyId { get; set; }

    /// <summary>La empresa: su código se lee, no se guarda.</summary>
    public PartyRecord Party { get; set; } = null!;

    public string BusinessUnitCode { get; set; } = string.Empty;

    public byte StatusId { get; set; }

    public DateOnly ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public DateTimeOffset? EndedAt { get; set; }

    public string? EndedBy { get; set; }

    public string? EndReason { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;
}

/// <summary>Fila de <c>mdm.ServiceTaxTreatments</c>.</summary>
public sealed class ServiceTaxTreatmentRecord : ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public Guid ServiceId { get; set; }

    public byte KindId { get; set; }

    public string CountryCode { get; set; } = string.Empty;

    public string TaxAffectationTypeCode { get; set; } = string.Empty;

    public string? DetractionCode { get; set; }

    public DateOnly ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }
}

/// <summary>
/// Fila de <c>mdm.ServiceHistory</c>, de solo inserción: un evento por versión. No apunta al tratamiento que nombra, que puede haberse borrado
/// del borrador.
/// </summary>
public sealed class ServiceHistoryRecord : ITenantOwnedRecord
{
    public Guid ServiceId { get; set; }

    public long Version { get; set; }

    public Guid TenantId { get; set; }

    public string EventType { get; set; } = string.Empty;

    public DateTimeOffset OccurredAt { get; set; }

    public string Actor { get; set; } = string.Empty;

    public string? Reason { get; set; }

    public string? Comment { get; set; }

    public byte? UsageKindId { get; set; }

    public Guid? TaxTreatmentId { get; set; }
}

/// <summary>Lo común de los catálogos del servicio que son de la plataforma. La auditoría es nula en la carga inicial: el contrato pide no inventarla.</summary>
public abstract class ServiceCatalogRecord : IPlatformRecord
{
    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public bool IsActive { get; set; }

    public long Version { get; set; }

    public DateTimeOffset? CreatedAt { get; set; }

    public string? CreatedBy { get; set; }

    public DateTimeOffset? UpdatedAt { get; set; }

    public string? UpdatedBy { get; set; }
}

/// <summary>Un código tributario del catálogo oficial de un país.</summary>
public abstract class TaxCatalogRecord : ServiceCatalogRecord
{
    public string CountryCode { get; set; } = string.Empty;

    /// <summary>El de la fuente oficial, sin el prefijo del país.</summary>
    public string OfficialCode { get; set; } = string.Empty;

    /// <summary>De la carga inicial. No cambia, aunque alguien lo contraste con la fuente.</summary>
    public bool Seeded { get; set; }

    public DateTimeOffset? FirstActivatedAt { get; set; }

    public string? FirstActivatedBy { get; set; }

    public DateTimeOffset? VerifiedAt { get; set; }

    public string? VerifiedBy { get; set; }

    /// <summary>
    /// Versión del código para la que vale la marca. Una réplica anterior a D-135 cambia el código sin conocer estas columnas: sube
    /// <c>Version</c> y esta se queda atrás, así que la marca deja de valer en vez de dar por contrastada una tasa que nadie miró.
    /// </summary>
    public long? VerifiedVersion { get; set; }

    /// <summary>¿Lo guardado es lo que alguien contrastó? <c>VerifiedAt</c> y <c>VerifiedBy</c> no se leen sin preguntarlo.</summary>
    public bool IsVerified() => VerifiedAt is not null && VerifiedVersion == Version;
}

/// <summary>Fila de <c>mdm.TaxAffectationTypes</c>.</summary>
public sealed class TaxAffectationTypeRecord : TaxCatalogRecord;

/// <summary>Fila de <c>mdm.DetractionCodes</c>.</summary>
public sealed class DetractionCodeRecord : TaxCatalogRecord
{
    public List<DetractionRateRecord> Rates { get; set; } = [];
}

/// <summary>Fila de <c>mdm.DetractionRates</c>: un tramo de la tasa.</summary>
public sealed class DetractionRateRecord : IPlatformRecord
{
    public string DetractionCode { get; set; } = string.Empty;

    public DateOnly ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public decimal RatePercent { get; set; }
}

/// <summary>Fila de <c>mdm.AdditionalDataProfiles</c>.</summary>
public sealed class AdditionalDataProfileRecord : ServiceCatalogRecord;

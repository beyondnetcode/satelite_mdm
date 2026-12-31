namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>Fila de <c>mdm_geo.Successions</c>: un cambio del territorio por ley, propuesto o decidido.</summary>
public sealed class SuccessionRecord : IPlatformRecord
{
    public Guid Id { get; set; }

    public byte TypeId { get; set; }

    public byte StatusId { get; set; }

    public string LegalAct { get; set; } = string.Empty;

    public DateOnly EffectiveOn { get; set; }

    public string? Note { get; set; }

    public DateTimeOffset ProposedAt { get; set; }

    public string ProposedBy { get; set; } = string.Empty;

    public DateTimeOffset? DecidedAt { get; set; }

    public string? DecidedBy { get; set; }

    public string? DecisionReason { get; set; }

    public long Version { get; set; }

    public List<SuccessionParticipantRecord> Participants { get; set; } = [];
}

/// <summary>Fila de <c>mdm_geo.SuccessionParticipants</c>: un lugar, qué le pasa y si ya le pasó.</summary>
public sealed class SuccessionParticipantRecord : IPlatformRecord
{
    public Guid Id { get; set; }

    public Guid SuccessionId { get; set; }

    /// <summary>El orden en que se propusieron.</summary>
    public byte Position { get; set; }

    public Guid GeoPlaceId { get; set; }

    public byte RoleId { get; set; }

    public bool? ContinuesAfter { get; set; }

    public Guid? NewParentId { get; set; }

    /// <summary>El padre que tenía antes de este cambio, anotado al aplicarlo: dice de quién colgaba en una fecha anterior (D-104).</summary>
    public Guid? PreviousParentId { get; set; }

    public string? NewSchemeCode { get; set; }

    public string? NewCodeValue { get; set; }

    public string? NewOfficialName { get; set; }

    public DateTimeOffset? AppliedAt { get; set; }

    public byte Attempts { get; set; }

    public DateTimeOffset? FailedAt { get; set; }

    public string? FailureReason { get; set; }

    public SuccessionRecord Succession { get; set; } = null!;
}

/// <summary>Fila de <c>mdm_geo.GeoPlaceSuccessors</c>: un lugar que quedó en el sitio de uno histórico.</summary>
public sealed class GeoPlaceSuccessorRecord : IPlatformRecord
{
    public Guid GeoPlaceId { get; set; }

    public Guid SuccessorId { get; set; }
}

/// <summary>
/// Fila de <c>mdm.SuccessionAddressReviews</c>: lo que un tenant decidió sobre una dirección suya. Que no haya fila es que sigue pendiente.
/// </summary>
public sealed class SuccessionAddressReviewRecord : ITenantOwnedRecord
{
    public Guid SuccessionId { get; set; }

    /// <summary>La sede o la ubicación. Sin clave foránea: son dos tablas.</summary>
    public Guid OwnerId { get; set; }

    public Guid TenantId { get; set; }

    public byte OwnerTypeId { get; set; }

    public byte DecisionId { get; set; }

    public Guid? TargetPlaceId { get; set; }

    public DateTimeOffset ResolvedAt { get; set; }

    public string ResolvedBy { get; set; } = string.Empty;

    public string? Reason { get; set; }
}

/// <summary>Fila de <c>mdm_geo.PostalZones</c>.</summary>
public sealed class PostalZoneRecord : AuditedRecord, IPlatformRecord
{
    public Guid Id { get; set; }

    public Guid CountryPlaceId { get; set; }

    public string Code { get; set; } = string.Empty;

    public DateOnly ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public Guid SourceLicenseId { get; set; }

    public string? SourceVersion { get; set; }

    public long Version { get; set; }

    public SourceLicenseRecord Source { get; set; } = null!;

    public List<PostalZonePlaceRecord> Places { get; set; } = [];
}

/// <summary>Fila de <c>mdm_geo.PostalZonePlaces</c>.</summary>
public sealed class PostalZonePlaceRecord : IPlatformRecord
{
    public Guid PostalZoneId { get; set; }

    public Guid GeoPlaceId { get; set; }
}

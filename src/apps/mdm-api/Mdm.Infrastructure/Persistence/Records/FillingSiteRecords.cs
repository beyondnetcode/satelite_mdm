namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>Fila de <c>mdm.FillingSites</c>: un lugar donde se llenan contenedores, dentro de una sede de la misma Party.</summary>
public sealed class FillingSiteRecord : DatedPartRecord
{
    public Guid EstablishmentId { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string KindCode { get; set; } = string.Empty;

    public byte StatusId { get; set; }

    public decimal? Latitude { get; set; }

    public decimal? Longitude { get; set; }

    public int? GeofenceRadiusMeters { get; set; }

    /// <summary>La ubicación registrada donde está.</summary>
    public Guid? LocationId { get; set; }

    public string? AccessReference { get; set; }

    public byte? MaxSimultaneousContainers { get; set; }

    public bool AcceptsReefer { get; set; }

    public bool AcceptsDangerousGoods { get; set; }

    public string? ScheduleNotes { get; set; }

    public string? Observations { get; set; }

    public DateTimeOffset? ClosedAt { get; set; }

    public string? ClosedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTimeOffset? UpdatedAt { get; set; }

    public string? UpdatedBy { get; set; }

    public List<FillingZoneRecord> Zones { get; set; } = [];
}

/// <summary>Fila de <c>mdm.FillingZones</c>.</summary>
public sealed class FillingZoneRecord : ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public Guid FillingSiteId { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public byte? MaxSimultaneousContainers { get; set; }

    public string? Observations { get; set; }

    public byte StatusId { get; set; }
}

/// <summary>Fila de <c>mdm.FillingSiteKinds</c> (C-26).</summary>
public sealed class FillingSiteKindRecord : PartyCatalogRecord;

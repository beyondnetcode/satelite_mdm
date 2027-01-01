namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>Fila de <c>mdm.BusinessUnits</c> (C-27, D-114). Su código es la clave; el <c>Id</c> la nombra en la pista de auditoría.</summary>
public sealed class BusinessUnitRecord : PartyCatalogRecord
{
    public Guid Id { get; set; }

    public string? Description { get; set; }
}

/// <summary>Fila de <c>mdm.PartyBusinessUnits</c>: una unidad de negocio que opera una empresa del grupo.</summary>
public sealed class PartyBusinessUnitRecord : DatedPartRecord
{
    public string BusinessUnitCode { get; set; } = string.Empty;

    /// <summary>El rol de la misma Party que la habilita.</summary>
    public Guid PartyRoleId { get; set; }

    public byte StatusId { get; set; }

    public string? Observations { get; set; }

    public DateTimeOffset? EndedAt { get; set; }

    public string? EndedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTimeOffset? UpdatedAt { get; set; }

    public string? UpdatedBy { get; set; }

    public List<PartyBusinessUnitSystemRecord> Systems { get; set; } = [];
}

/// <summary>Fila de <c>mdm.PartyBusinessUnitSystems</c>: un sistema que usa esa unidad en esa empresa, hasta el día anterior a <c>RemovedOn</c>.</summary>
public sealed class PartyBusinessUnitSystemRecord : ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public Guid AssignmentId { get; set; }

    public Guid ExternalSystemId { get; set; }

    public string? InstanceCode { get; set; }

    public DateOnly AddedOn { get; set; }

    public DateOnly? RemovedOn { get; set; }
}

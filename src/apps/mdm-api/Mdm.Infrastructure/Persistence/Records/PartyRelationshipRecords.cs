namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>Fila de <c>mdm.PartyRelationships</c>: una relación con vigencia entre dos Parties del mismo tenant.</summary>
public sealed class PartyRelationshipRecord : AuditedRecord, ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public Guid FromPartyId { get; set; }

    public Guid ToPartyId { get; set; }

    public string KindCode { get; set; } = string.Empty;

    public DateOnly ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public byte StatusId { get; set; }

    public long Version { get; set; }
}

/// <summary>Fila de <c>mdm.RelationshipKinds</c> (C-04). Su código es la clave; el <c>Id</c> lo nombra en la pista de auditoría.</summary>
public sealed class RelationshipKindRecord : PartyCatalogRecord
{
    public Guid Id { get; set; }

    public string FromLabel { get; set; } = string.Empty;

    public string ToLabel { get; set; } = string.Empty;

    public bool FromRoleRequired { get; set; }

    public bool ToRoleRequired { get; set; }

    public List<RelationshipKindRoleTypeRecord> RoleTypes { get; set; } = [];
}

/// <summary>Fila de <c>mdm.RelationshipKindRoleTypes</c>: un rol admitido en un extremo. Un extremo sin filas admite a cualquier Party.</summary>
public sealed class RelationshipKindRoleTypeRecord : IPlatformRecord
{
    public string KindCode { get; set; } = string.Empty;

    /// <summary>1, origen; 2, destino.</summary>
    public byte EndId { get; set; }

    public string RoleTypeCode { get; set; } = string.Empty;
}

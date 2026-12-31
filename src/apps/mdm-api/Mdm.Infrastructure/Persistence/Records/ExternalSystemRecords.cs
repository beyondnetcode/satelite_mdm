namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>Fila de <c>mdm.ExternalSystems</c>: un sistema del catálogo del tenant.</summary>
public sealed class ExternalSystemRecord : AuditedRecord, ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string? Description { get; set; }

    public byte OriginId { get; set; }

    public bool AcceptsReferences { get; set; }

    public byte StatusId { get; set; }

    public long Version { get; set; }

    public List<ExternalSystemInstanceRecord> Instances { get; set; } = [];

    public List<ExternalSystemObjectTypeRecord> ObjectTypes { get; set; } = [];
}

/// <summary>Lo común de una instancia y un tipo de objeto: su código es único en su sistema y no se quita.</summary>
public abstract class ExternalSystemEntryRecord : ITenantOwnedRecord
{
    public Guid TenantId { get; set; }

    public Guid ExternalSystemId { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public bool IsActive { get; set; }
}

/// <summary>Fila de <c>mdm.ExternalSystemInstances</c>.</summary>
public sealed class ExternalSystemInstanceRecord : ExternalSystemEntryRecord;

/// <summary>Fila de <c>mdm.ExternalSystemObjectTypes</c>. <c>AppliesTo</c> es la suma de los objetos a los que se aplica.</summary>
public sealed class ExternalSystemObjectTypeRecord : ExternalSystemEntryRecord
{
    public byte AppliesTo { get; set; }
}

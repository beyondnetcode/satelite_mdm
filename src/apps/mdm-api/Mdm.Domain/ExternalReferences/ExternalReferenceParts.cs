using Mdm.Domain.ExternalSystems;

namespace Mdm.Domain.ExternalReferences;

/// <summary>Cómo va la referencia con el otro sistema. Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class SyncStatus : DomainEnumeration
{
    public static readonly SyncStatus Linked = new(1, nameof(Linked));
    public static readonly SyncStatus PendingSync = new(2, nameof(PendingSync));
    public static readonly SyncStatus SyncFailed = new(3, nameof(SyncFailed));

    /// <summary>Terminal: la clave no vuelve a usarse.</summary>
    public static readonly SyncStatus Unlinked = new(4, nameof(Unlinked));

    private SyncStatus(int id, string name) : base(id, name)
    {
    }

    public static SyncStatus? Find(string? name) => GetAll<SyncStatus>().FirstOrDefault(s => string.Equals(s.Name, name, StringComparison.Ordinal));
}

/// <summary>El código que otro sistema da a un objeto. Se compara exacto, con mayúsculas y minúsculas.</summary>
public sealed record ExternalKey(string SystemCode, string? SystemInstance, string ObjectType, string Key)
{
    public const int MaxKeyLength = 100;

    /// <summary>Sin espacios alrededor; una instancia vacía es ninguna.</summary>
    public static ExternalKey From(string? systemCode, string? systemInstance, (string? ObjectType, string? Key) target)
    {
        var instance = systemInstance?.Trim();
        return new ExternalKey(Trim(systemCode), string.IsNullOrEmpty(instance) ? null : instance, Trim(target.ObjectType), Trim(target.Key));
    }

    private static string Trim(string? value) => (value ?? string.Empty).Trim();
}

/// <summary>Lo que se vincula: un socio, una sede, un rol o un servicio.</summary>
public sealed record ReferenceTarget(ExternalObjectKinds Kind, Guid Id);

/// <summary>Un dato que falta o no vale, y en qué campo.</summary>
public sealed record FieldError(string Code, string Field);

/// <summary>Lo que hay que saber de lo que se vincula. <c>PartyId</c>, el socio o el dueño de la sede o del rol; nulo en un servicio.</summary>
public sealed record TargetState(Guid? PartyId, bool IsOpen);

/// <summary>Lo que solo la base sabe al vincular. Un sistema o un objeto nulos no existen.</summary>
public sealed record ReferenceFacts(ExternalSystem? System, TargetState? Target, bool KeyTaken);

/// <summary>Foto persistida de una referencia.</summary>
public sealed record ExternalReferenceSnapshot(Guid Id, ExternalKey Key, ReferenceTarget Target, SyncStatus Status)
{
    public Guid? PartyId { get; init; }

    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }
}

/// <summary>Estado de la referencia, inmutable: cada cambio produce una copia. Solo cambia su estado.</summary>
public sealed record ExternalReferenceProps : IProps
{
    public required Guid Id { get; init; }

    public required ExternalKey Key { get; init; }

    public required ReferenceTarget Target { get; init; }

    public Guid? PartyId { get; init; }

    public required SyncStatus Status { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };
}

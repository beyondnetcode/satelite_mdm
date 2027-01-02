namespace Mdm.Domain.Services;

/// <summary>Foto persistida de un servicio con sus usos y tratamientos. El historial no va aquí: solo crece y se lee aparte.</summary>
public sealed record ServiceSnapshot(Guid Id, string Code, ServiceData Data, ServiceStatus Status)
{
    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }

    public IReadOnlyList<ServiceUsage> Usages { get; init; } = [];

    public ActivationRequest? Request { get; init; }

    public FirstActivation? Activation { get; init; }

    /// <summary>Quién cambió el borrador, según su historial; hace falta mientras hay una solicitud que decidir.</summary>
    public IReadOnlyList<string> DraftEditors { get; init; } = [];
}

/// <summary>Estado propio del servicio, inmutable: cada cambio produce una copia. El código no cambia nunca.</summary>
public sealed record ServiceProps : IProps
{
    public required Guid Id { get; init; }

    public required ServiceCode Code { get; init; }

    public required ServiceDetails Details { get; init; }

    public required ServiceStatus Status { get; init; }

    public required AuditValueObject Audit { get; init; }

    public required IReadOnlyList<ServiceUsage> Usages { get; init; }

    public ActivationRequest? Request { get; init; }

    public FirstActivation? Activation { get; init; }

    public IReadOnlyList<string> DraftEditors { get; init; } = [];

    object ICloneable.Clone() => this with { };

    internal static ServiceProps From(ServiceSnapshot snapshot) => new()
    {
        Id = snapshot.Id,
        Code = ServiceCode.Create(snapshot.Code),
        Details = ServiceDetails.Create(snapshot.Data),
        Status = snapshot.Status,
        Audit = AuditValueObject.Load(snapshot.Audit),
        Usages = [.. snapshot.Usages],
        Request = snapshot.Request,
        Activation = snapshot.Activation,
        DraftEditors = [.. snapshot.DraftEditors],
    };
}

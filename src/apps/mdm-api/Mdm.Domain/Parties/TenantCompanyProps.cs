namespace Mdm.Domain.Parties;

/// <summary>Estado del vínculo, inmutable: cada cambio produce una copia.</summary>
public sealed record TenantCompanyProps : IProps
{
    public required Guid PartyId { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };
}

namespace Mdm.Domain.BusinessUnits;

/// <summary>Estado de una unidad de negocio. No se borra: se desactiva.</summary>
public sealed class BusinessUnitStatus : DomainEnumeration
{
    public static readonly BusinessUnitStatus Active = new(1, nameof(Active));
    public static readonly BusinessUnitStatus Inactive = new(2, nameof(Inactive));

    private BusinessUnitStatus(int id, string name) : base(id, name)
    {
    }

    public static BusinessUnitStatus Of(bool isActive) => isActive ? Active : Inactive;
}

/// <summary>Lo editable de una unidad.</summary>
public sealed record BusinessUnitData(Name Name, UnitDescription Description);

/// <summary>Foto persistida de una unidad de negocio.</summary>
public sealed record BusinessUnitSnapshot(Guid Id, string Code, string Name, BusinessUnitStatus Status)
{
    public string? Description { get; init; }

    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }
}

/// <summary>Estado de la unidad, inmutable: cada cambio produce una copia. El código no cambia nunca.</summary>
public sealed record BusinessUnitProps : IProps
{
    public required Guid Id { get; init; }

    public required BusinessUnitCode Code { get; init; }

    public required BusinessUnitData Data { get; init; }

    public required BusinessUnitStatus Status { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };

    internal static BusinessUnitProps From(BusinessUnitSnapshot snapshot) => new()
    {
        Id = snapshot.Id,
        Code = BusinessUnitCode.Create(snapshot.Code),
        Data = new BusinessUnitData(Name.Create(snapshot.Name), UnitDescription.Create(snapshot.Description)),
        Status = snapshot.Status,
        Audit = AuditValueObject.Load(snapshot.Audit),
    };
}

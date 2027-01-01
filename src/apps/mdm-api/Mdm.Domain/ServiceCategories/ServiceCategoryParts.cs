namespace Mdm.Domain.ServiceCategories;

/// <summary>Estado de una categoría. No se borra: se desactiva.</summary>
public sealed class CategoryStatus : DomainEnumeration
{
    public static readonly CategoryStatus Active = new(1, nameof(Active));
    public static readonly CategoryStatus Inactive = new(2, nameof(Inactive));

    private CategoryStatus(int id, string name) : base(id, name)
    {
    }

    public static CategoryStatus Of(bool isActive) => isActive ? Active : Inactive;
}

/// <summary>Lo que se pide al dar de alta una categoría, con el estado en el que nace.</summary>
public sealed record NewServiceCategory(CategoryCode Code, Name Name, CategoryStatus Status);

/// <summary>Foto persistida de una categoría.</summary>
public sealed record ServiceCategorySnapshot(Guid Id, string Code, string Name, CategoryStatus Status)
{
    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }
}

/// <summary>Estado de la categoría, inmutable: cada cambio produce una copia. El código no cambia nunca.</summary>
public sealed record ServiceCategoryProps : IProps
{
    public required Guid Id { get; init; }

    public required CategoryCode Code { get; init; }

    public required Name Name { get; init; }

    public required CategoryStatus Status { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };

    internal static ServiceCategoryProps From(ServiceCategorySnapshot snapshot) => new()
    {
        Id = snapshot.Id,
        Code = CategoryCode.Create(snapshot.Code),
        Name = Name.Create(snapshot.Name),
        Status = snapshot.Status,
        Audit = AuditValueObject.Load(snapshot.Audit),
    };
}

namespace Mdm.Domain.ExternalSystems;

/// <summary>Estado de un sistema externo, reversible. Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class ExternalSystemStatus : DomainEnumeration
{
    public static readonly ExternalSystemStatus Active = new(1, nameof(Active));
    public static readonly ExternalSystemStatus Inactive = new(2, nameof(Inactive));

    private ExternalSystemStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>De quién es el sistema (ADR-0295 D4).</summary>
public sealed class SystemOrigin : DomainEnumeration
{
    /// <summary>De la suite: su código es una de sus siglas. No cambia.</summary>
    public static readonly SystemOrigin INTERNAL = new(1, nameof(INTERNAL));

    /// <summary>De terceros, operado por el grupo: el ERP corporativo.</summary>
    public static readonly SystemOrigin GROUP = new(2, nameof(GROUP));

    /// <summary>De un cliente o de otro tercero. Es el que vale si no se dice.</summary>
    public static readonly SystemOrigin CUSTOMER = new(3, nameof(CUSTOMER));

    private SystemOrigin(int id, string name) : base(id, name)
    {
    }

    public static SystemOrigin? Find(string? name) => GetAll<SystemOrigin>().FirstOrDefault(o => string.Equals(o.Name, name, StringComparison.Ordinal));
}

/// <summary>A qué objetos de MDM se aplica un tipo de objeto. Los valores se persisten: se añaden, no se renumeran.</summary>
[Flags]
public enum ExternalObjectKinds
{
    None = 0,
    Establishment = 1,
    Party = 2,
    PartyRole = 4,
    Service = 8,
    All = Establishment | Party | PartyRole | Service,
}

/// <summary>Los nombres del contrato de <see cref="ExternalObjectKinds"/>, en orden alfabético.</summary>
public static class ExternalObjectKindNames
{
    private static readonly (string Name, ExternalObjectKinds Kind)[] Names =
    [
        ("ESTABLISHMENT", ExternalObjectKinds.Establishment),
        ("PARTY", ExternalObjectKinds.Party),
        ("PARTY_ROLE", ExternalObjectKinds.PartyRole),
        ("SERVICE", ExternalObjectKinds.Service),
    ];

    public static IReadOnlyList<string> Of(ExternalObjectKinds kinds) => [.. Names.Where(n => kinds.HasFlag(n.Kind)).Select(n => n.Name)];

    /// <summary>Sin valores, todos; con uno desconocido, ninguno, que la regla del tipo rechaza.</summary>
    public static ExternalObjectKinds Parse(IReadOnlyCollection<string?>? names)
    {
        if (names is null || names.Count == 0)
        {
            return ExternalObjectKinds.All;
        }

        var kinds = names.Select(name => Array.Find(Names, n => n.Name == name?.Trim()).Kind).ToList();
        return kinds.Contains(ExternalObjectKinds.None) ? ExternalObjectKinds.None : kinds.Aggregate((all, kind) => all | kind);
    }
}

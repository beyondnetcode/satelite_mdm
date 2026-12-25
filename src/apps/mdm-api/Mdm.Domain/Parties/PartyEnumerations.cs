namespace Mdm.Domain.Parties;

/// <summary>Qué es la Party. Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class PartyType : DomainEnumeration
{
    public static readonly PartyType ORGANIZATION = new(1, nameof(ORGANIZATION));
    public static readonly PartyType PERSON = new(2, nameof(PERSON));

    private PartyType(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Active ⇄ Suspended; Active | Suspended → Archived (terminal). <c>Merged</c> está reservado para la fusión (G-548).</summary>
public sealed class PartyStatus : DomainEnumeration
{
    public static readonly PartyStatus Active = new(1, nameof(Active));
    public static readonly PartyStatus Suspended = new(2, nameof(Suspended));
    public static readonly PartyStatus Archived = new(3, nameof(Archived));
    public static readonly PartyStatus Merged = new(4, nameof(Merged));

    private PartyStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Estado de un rol: Active ⇄ Suspended; cualquiera de los dos → Terminated (terminal).</summary>
public sealed class PartyRoleStatus : DomainEnumeration
{
    public static readonly PartyRoleStatus Active = new(1, nameof(Active));
    public static readonly PartyRoleStatus Suspended = new(2, nameof(Suspended));
    public static readonly PartyRoleStatus Terminated = new(3, nameof(Terminated));

    private PartyRoleStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Uso de un tipo de rol (D-074): papel estable de la empresa o función en un documento.</summary>
public sealed class RoleNature : DomainEnumeration
{
    public static readonly RoleNature STANDING = new(1, nameof(STANDING));
    public static readonly RoleNature TRANSACTIONAL = new(2, nameof(TRANSACTIONAL));

    private RoleNature(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Para qué sirve la dirección de una sede (D-074). El orden de los identificadores es el del contrato.</summary>
public sealed class AddressPurpose : DomainEnumeration
{
    public static readonly AddressPurpose FISCAL = new(1, nameof(FISCAL));
    public static readonly AddressPurpose BILLING = new(2, nameof(BILLING));
    public static readonly AddressPurpose DELIVERY = new(3, nameof(DELIVERY));
    public static readonly AddressPurpose PICKUP = new(4, nameof(PICKUP));

    private AddressPurpose(int id, string name) : base(id, name)
    {
    }
}

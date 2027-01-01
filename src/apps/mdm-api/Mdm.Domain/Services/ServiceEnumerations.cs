namespace Mdm.Domain.Services;

/// <summary>
/// Draft → Active (con un segundo usuario) | Discarded; Active ⇄ Blocked; Active | Blocked → Discontinued. Los dos finales son terminales. Los
/// identificadores se persisten: se añaden, no se renumeran.
/// </summary>
public sealed class ServiceStatus : DomainEnumeration
{
    public static readonly ServiceStatus Draft = new(1, nameof(Draft));
    public static readonly ServiceStatus Active = new(2, nameof(Active));
    public static readonly ServiceStatus Blocked = new(3, nameof(Blocked));
    public static readonly ServiceStatus Discontinued = new(4, nameof(Discontinued));
    public static readonly ServiceStatus Discarded = new(5, nameof(Discarded));

    private ServiceStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Para qué se usa el servicio. Enumeración cerrada: como mucho un uso de cada clase (<c>INV-SRV-02</c>).</summary>
public sealed class UsageKind : DomainEnumeration
{
    public static readonly UsageKind SALE = new(1, nameof(SALE));
    public static readonly UsageKind PURCHASE = new(2, nameof(PURCHASE));

    private UsageKind(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Estado de un uso: Open ⇄ Blocked, sin tocar el otro uso (ADR-0267 D2).</summary>
public sealed class UsageStatus : DomainEnumeration
{
    public static readonly UsageStatus Open = new(1, nameof(Open));
    public static readonly UsageStatus Blocked = new(2, nameof(Blocked));

    private UsageStatus(int id, string name) : base(id, name)
    {
    }
}

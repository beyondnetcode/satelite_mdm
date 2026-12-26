namespace Mdm.Domain.Geography.Successions;

/// <summary>Qué cambia en el territorio. Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class SuccessionType : DomainEnumeration
{
    public static readonly SuccessionType Creation = new(1, "Creation");
    public static readonly SuccessionType Split = new(2, "Split");
    public static readonly SuccessionType Merge = new(3, "Merge");
    public static readonly SuccessionType Rename = new(4, "Rename");
    public static readonly SuccessionType Recoding = new(5, "Recoding");
    public static readonly SuccessionType Reassignment = new(6, "Reassignment");

    private SuccessionType(int id, string name) : base(id, name)
    {
    }

    /// <summary>¿Cambia un solo lugar, que sigue siendo el mismo?</summary>
    public bool HasSubject => Id >= Rename.Id;
}

public sealed class SuccessionStatus : DomainEnumeration
{
    public static readonly SuccessionStatus Proposed = new(1, "Proposed");
    public static readonly SuccessionStatus Approved = new(2, "Approved");
    public static readonly SuccessionStatus Applied = new(3, "Applied");
    public static readonly SuccessionStatus Rejected = new(4, "Rejected");

    private SuccessionStatus(int id, string name) : base(id, name)
    {
    }
}

public sealed class ParticipantRole : DomainEnumeration
{
    public static readonly ParticipantRole Predecessor = new(1, "Predecessor");
    public static readonly ParticipantRole Successor = new(2, "Successor");
    public static readonly ParticipantRole Subject = new(3, "Subject");

    private ParticipantRole(int id, string name) : base(id, name)
    {
    }
}

/// <summary>De qué es una dirección afectada: de una sede que la lleva escrita o de una ubicación.</summary>
public sealed class AddressOwnerType : DomainEnumeration
{
    public static readonly AddressOwnerType Establishment = new(1, "Establishment");
    public static readonly AddressOwnerType Location = new(2, "Location");

    private AddressOwnerType(int id, string name) : base(id, name)
    {
    }
}

public sealed class AddressReviewDecision : DomainEnumeration
{
    public static readonly AddressReviewDecision Reassign = new(1, "Reassign");
    public static readonly AddressReviewDecision Keep = new(2, "Keep");

    private AddressReviewDecision(int id, string name) : base(id, name)
    {
    }
}

/// <summary>En qué quedó la revisión de una dirección. No se guarda: sale de si hay decisión y de cuál es.</summary>
public sealed class AddressReviewStatus : DomainEnumeration
{
    public static readonly AddressReviewStatus Pending = new(0, "Pending");
    public static readonly AddressReviewStatus Reassigned = new(1, "Reassigned");
    public static readonly AddressReviewStatus Kept = new(2, "Kept");

    private AddressReviewStatus(int id, string name) : base(id, name)
    {
    }
}

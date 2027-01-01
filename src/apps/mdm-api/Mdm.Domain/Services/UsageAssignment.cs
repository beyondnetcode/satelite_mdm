using Mdm.Domain.Parties;

namespace Mdm.Domain.Services;

/// <summary>Una empresa del grupo y una de sus unidades de negocio.</summary>
public sealed record CompanyUnit(Guid PartyId, string BusinessUnitCode);

/// <summary>Cuándo, quién y por qué se terminó una asociación.</summary>
public sealed record UsageAssignmentClosure(DateTimeOffset At, string By, string? Reason);

/// <summary>
/// Con qué empresa y unidad se usa un uso del servicio (ADR-0296 D1). No se edita: se termina, sin vuelta atrás, y se añade otra. Anulada antes de
/// empezar, su «hasta» es el día anterior a su «desde».
/// </summary>
public sealed record UsageAssignment(Guid Id, CompanyUnit Target, AssignmentStatus Status, Validity Validity)
{
    public UsageAssignmentClosure? Closure { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }

    public required string CreatedBy { get; init; }

    public AssignmentDisplay DisplayOn(DateOnly day) => AssignmentPeriod.DisplayOn(Status, Validity, day);

    /// <summary>La misma empresa y unidad no se asocia dos veces el mismo día, aunque una esté terminada.</summary>
    internal bool Clashes(NewUsageAssignment other) => Target == other.Target && AssignmentPeriod.SharesDay(Validity, other.Validity);

    internal UsageAssignment End(DateOnly validTo, UsageAssignmentClosure closure) =>
        this with { Status = AssignmentStatus.Ended, Validity = Validity with { To = validTo }, Closure = closure };
}

/// <summary>Asociación que llega en un alta.</summary>
public sealed record NewUsageAssignment(CompanyUnit Target, Validity Validity);

/// <summary>
/// Lo que Socios sabe de una empresa y una unidad: si existen, si la unidad se ofrece (nulo, no existe) y si la empresa la tiene asignada y vigente
/// el día en que empieza la asociación.
/// </summary>
public sealed record CompanyUnitFacts(bool CompanyExists, bool? UnitIsActive, bool IsAssigned)
{
    public static readonly CompanyUnitFacts Unknown = new(false, null, false);
}

/// <summary>Qué asociación de qué uso.</summary>
public sealed record AssignmentRef(UsageKind Kind, Guid AssignmentId);

/// <summary>Hasta cuándo cuenta una asociación que se termina, y por qué. Sin fecha, hoy o su «hasta», lo que llegue antes.</summary>
public sealed record AssignmentEnd(DateOnly? ValidTo, string? Reason);

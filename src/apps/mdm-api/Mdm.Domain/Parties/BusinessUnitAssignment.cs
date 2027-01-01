namespace Mdm.Domain.Parties;

using Mdm.Domain.ExternalSystems;

/// <summary>Estado guardado de una asignación: Active → Ended (terminal, <c>INV-PTY-32</c>). Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class AssignmentStatus : DomainEnumeration
{
    public static readonly AssignmentStatus Active = new(1, nameof(Active));
    public static readonly AssignmentStatus Ended = new(2, nameof(Ended));

    private AssignmentStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Cómo se ve una asignación un día dado. Se deriva; no se guarda.</summary>
public enum AssignmentDisplay
{
    Scheduled,
    Current,
    Expired,
    Ended,
}

/// <summary>Uso de un sistema por una unidad en esa empresa, desde <c>AddedOn</c> y hasta el día anterior a <c>RemovedOn</c>. Quitarlo no lo borra.</summary>
public sealed record SystemUse(Guid Id, Guid SystemId, string? InstanceCode, DateOnly AddedOn)
{
    /// <summary>Primer día sin uso; nulo mientras se usa. Igual a <c>AddedOn</c> si nunca se usó.</summary>
    public DateOnly? RemovedOn { get; init; }

    public bool IsInUse => RemovedOn is null;

    /// <summary>Deja de usarse como tarde ese día; uno que empezaba después queda como nunca usado.</summary>
    internal SystemUse EndBy(DateOnly day)
    {
        if (RemovedOn <= day)
        {
            return this;
        }

        return this with { RemovedOn = AddedOn > day ? AddedOn : day };
    }

    public bool IsInUseOn(DateOnly day) => AddedOn <= day && (RemovedOn is null || day < RemovedOn);
}

/// <summary>Quién creó y quién cambió por última vez una asignación, y cuándo.</summary>
public sealed record AssignmentAudit(DateTimeOffset CreatedAt, string CreatedBy)
{
    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Cuándo y quién terminó una asignación.</summary>
public sealed record AssignmentClosure(DateTimeOffset At, string By);

/// <summary>
/// Una unidad de negocio que opera una empresa del grupo, con los sistemas que usa en ella. La habilita uno de sus roles, que no cambia.
/// Anulada antes de empezar, su «hasta» es el día anterior a su «desde»: no ocupa ningún día.
/// </summary>
public sealed record BusinessUnitAssignment(Guid Id, string BusinessUnitCode, Guid RoleId, AssignmentStatus Status, Validity Validity)
{
    public string? Observations { get; init; }

    public IReadOnlyList<SystemUse> Systems { get; init; } = [];

    public AssignmentClosure? Closure { get; init; }

    public required AssignmentAudit Audit { get; init; }

    public AssignmentDisplay DisplayOn(DateOnly day)
    {
        if (Status == AssignmentStatus.Ended)
        {
            return AssignmentDisplay.Ended;
        }

        if (Validity.From > day)
        {
            return AssignmentDisplay.Scheduled;
        }

        return Validity.Includes(day) ? AssignmentDisplay.Current : AssignmentDisplay.Expired;
    }

    /// <summary><c>INV-PTY-28</c>: dos de la misma unidad no comparten día ni «desde».</summary>
    internal bool Clashes(string businessUnitCode, Validity other)
    {
        if (!string.Equals(BusinessUnitCode, businessUnitCode, StringComparison.Ordinal))
        {
            return false;
        }

        return Validity.From == other.From || (!(Validity.To < Validity.From) && Validity.Overlaps(other));
    }

    /// <summary>La deja terminada en esa fecha: quita los sistemas en uso y acorta los que se iban a quitar después (<c>INV-PTY-33</c>).</summary>
    internal BusinessUnitAssignment End(DateOnly validTo, AssignmentClosure closure)
    {
        var firstDayWithout = validTo.AddDays(1);
        return this with
        {
            Status = AssignmentStatus.Ended,
            Validity = Validity with { To = validTo },
            Closure = closure,
            Systems = [.. Systems.Select(s => s.EndBy(firstDayWithout))],
            Audit = Audit with { UpdatedAt = closure.At, UpdatedBy = closure.By },
        };
    }
}

/// <summary>Sistema que llega en una escritura, por su código. Sin <c>AddedOn</c>, el mayor entre hoy y el «desde» de la asignación.</summary>
public sealed record NewSystemUse(string SystemCode, string? InstanceCode, DateOnly? AddedOn);

/// <summary>Lo editable de una asignación. En un cambio, los sistemas que faltan se quitan en <c>RemovedOn</c>.</summary>
public sealed record AssignmentTerms(DateOnly? ValidTo)
{
    public const int MaxObservations = 500;
    public const int MaxSystems = 20;

    public string? Observations { get; init; }

    public IReadOnlyList<NewSystemUse> Systems { get; init; } = [];

    public DateOnly? RemovedOn { get; init; }
}

/// <summary>Asignación que llega en un alta.</summary>
public sealed record NewAssignment(string BusinessUnitCode, DateOnly ValidFrom, AssignmentTerms Terms)
{
    public Validity Validity => new(ValidFrom, Terms.ValidTo);
}

/// <summary>Lo que una asignación necesita saber de un sistema del catálogo del tenant; las instancias, por su código y si están activas.</summary>
public sealed record AssignableSystem(Guid Id, bool IsActive, SystemOrigin Origin, IReadOnlyDictionary<string, bool> Instances)
{
    /// <summary><c>INV-PTY-31</c>: existe, está activo y es de la suite o del grupo; la instancia, si se da, es suya y está activa.</summary>
    internal static string? Check(AssignableSystem? system, string? instanceCode) => system switch
    {
        null => PartyBusinessUnitErrors.SystemUnknown,
        { IsActive: false } => PartyBusinessUnitErrors.SystemInactive,
        _ when system.Origin == SystemOrigin.CUSTOMER => PartyBusinessUnitErrors.SystemNotAssignable,
        _ => instanceCode is null ? null : system.CheckInstance(instanceCode),
    };

    private string? CheckInstance(string code)
    {
        if (!Instances.TryGetValue(code, out var isActive))
        {
            return PartyBusinessUnitErrors.SystemInstanceUnknown;
        }

        return isActive ? null : PartyBusinessUnitErrors.SystemInstanceInactive;
    }
}

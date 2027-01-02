namespace Mdm.Application.Parties.DTOs;

/// <summary>Uso de un sistema en una asignación, hasta el día anterior a <c>RemovedOn</c>; nombre, procedencia y actividad, los del catálogo de hoy.</summary>
public sealed record PartyBusinessUnitSystemDto(Guid Id, Guid SystemId, string SystemCode, string SystemName)
{
    public required string SystemOrigin { get; init; }

    public bool SystemIsActive { get; init; }

    public string? SystemInstanceCode { get; init; }

    public string? SystemInstanceName { get; init; }

    /// <summary><c>InUse</c> o <c>Removed</c>.</summary>
    public required string Status { get; init; }

    public DateOnly AddedOn { get; init; }

    public DateOnly? RemovedOn { get; init; }

    public bool InUseOnAsOf { get; init; }
}

/// <summary>Asignación de una unidad de negocio, evaluada en <c>AsOf</c> (BU-01, BU-02 y P-03).</summary>
public record PartyBusinessUnitDto(Guid Id, Guid PartyId, long PartyVersion, Guid PartyRoleId)
{
    public required string BusinessUnitCode { get; init; }

    public required string BusinessUnitName { get; init; }

    public bool BusinessUnitIsActive { get; init; }

    public required string Status { get; init; }

    public required string DisplayStatus { get; init; }

    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public DateOnly AsOf { get; init; }

    /// <summary>Solo por sus fechas.</summary>
    public bool IsCurrent { get; init; }

    public bool IsEffective { get; init; }

    /// <summary><c>full</c> si <c>AsOf</c> es hoy; de otro día solo cuentan las fechas: <c>intervals-only</c>.</summary>
    public required string Effectiveness { get; init; }

    public string? Observations { get; init; }

    public IReadOnlyList<PartyBusinessUnitSystemDto> Systems { get; init; } = [];

    public DateTimeOffset? EndedAt { get; init; }

    public string? EndedBy { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }

    public required string CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Fila de BU-06: la asignación con los datos mínimos de su empresa.</summary>
public sealed record BusinessUnitAssignmentDto : PartyBusinessUnitDto
{
    [System.Diagnostics.CodeAnalysis.SetsRequiredMembers]
    public BusinessUnitAssignmentDto(PartyBusinessUnitDto assignment, PartyLabelDto party, string partyStatus)
        : base(assignment)
    {
        ArgumentNullException.ThrowIfNull(party);
        (PartyCode, PartyLegalName) = party;
        PartyStatus = partyStatus;
    }

    public string PartyCode { get; }

    public string PartyLegalName { get; }

    public string PartyStatus { get; }
}

/// <summary>
/// Fila de BU-06 para quien ve servicios pero no organizaciones (D-133): la empresa que se puede asociar y desde cuándo. Los dos identificadores son
/// lo que S-26 pide y lo que distingue dos periodos de una misma empresa.
/// </summary>
public sealed record AssociableCompanyDto(Guid Id, Guid PartyId, string PartyCode, string PartyLegalName)
{
    public required string BusinessUnitCode { get; init; }

    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public static AssociableCompanyDto From(BusinessUnitAssignmentDto assignment)
    {
        ArgumentNullException.ThrowIfNull(assignment);
        return new AssociableCompanyDto(assignment.Id, assignment.PartyId, assignment.PartyCode, assignment.PartyLegalName)
        {
            BusinessUnitCode = assignment.BusinessUnitCode,
            ValidFrom = assignment.ValidFrom,
            ValidTo = assignment.ValidTo,
        };
    }
}

/// <summary>De qué depende lo que se lee de las asignaciones de una Party: su versión y las de los dos catálogos, cada una la suma de sus filas.</summary>
public sealed record AssignmentSources(long Party, long BusinessUnits, long Systems);

/// <summary>Asignaciones de una Party (BU-01) o una de ellas (BU-02), con lo que hace falta para saber si cambió.</summary>
public sealed record PartyBusinessUnitsDto(IReadOnlyList<PartyBusinessUnitDto> Items, AssignmentSources Sources)
{
    public DateOnly AsOf { get; init; }

    /// <summary>La misma fecha no dice lo mismo el día en que es hoy y los demás.</summary>
    public bool IsToday { get; init; }
}

/// <summary>Página de BU-06.</summary>
public sealed record AssignmentPageDto(IReadOnlyList<BusinessUnitAssignmentDto> Items, string? NextCursor, bool HasMore);

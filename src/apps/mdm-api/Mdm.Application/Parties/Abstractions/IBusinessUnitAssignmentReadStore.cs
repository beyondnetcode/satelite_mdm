namespace Mdm.Application.Parties.Abstractions;

using Mdm.Application.Parties.DTOs;

/// <summary>Puerto de lectura de las asignaciones de unidades de negocio. Solo ve las del tenant de la petición (ADR-0010).</summary>
public interface IBusinessUnitAssignmentReadStore
{
    /// <summary>Todas las de una Party, por unidad y «desde»; nulo si la Party no existe.</summary>
    Task<PartyBusinessUnitsDto?> ListAsync(Guid partyId, AssignmentDay day, CancellationToken ct);

    /// <summary>De todas las Parties, por unidad, código de la Party e <c>id</c>.</summary>
    Task<AssignmentRows> SearchAsync(AssignmentFilter filter, AssignmentWindow window, CancellationToken ct);
}

/// <summary>En qué día se evalúan. Con una fecha pedida, solo van los sistemas en uso ese día.</summary>
public sealed record AssignmentDay(DateOnly AsOf, DateOnly Today, bool OnlySystemsInUse)
{
    public bool IsToday => AsOf == Today;
}

/// <summary>Estado derivado por el que se filtra; <c>History</c> son las vencidas y las terminadas.</summary>
public enum AssignmentStatusFilter
{
    All,
    Current,
    Scheduled,
    Expired,
    Ended,
    History,
}

/// <summary>Filtros de BU-06 ya validados.</summary>
public sealed record AssignmentFilter(AssignmentDay Day)
{
    public Guid? PartyId { get; init; }

    public string? BusinessUnitCode { get; init; }

    public string? SystemCode { get; init; }

    public string? SystemInstanceCode { get; init; }

    public AssignmentStatusFilter Status { get; init; }

    public bool EffectiveOnly { get; init; }

    /// <summary>Las que siguen vivas hoy, vigentes o programadas, de una empresa activa; sea cual sea el día en que se evalúan.</summary>
    public bool AssociableOnly { get; init; }
}

/// <summary>Última fila vista.</summary>
public sealed record AssignmentPosition(string BusinessUnitCode, string PartyCode, Guid Id);

public sealed record AssignmentWindow(int Take, AssignmentPosition? After = null);

/// <summary>Filas leídas y la posición de la última, si hay más.</summary>
public sealed record AssignmentRows(IReadOnlyList<BusinessUnitAssignmentDto> Items, AssignmentPosition? Last);

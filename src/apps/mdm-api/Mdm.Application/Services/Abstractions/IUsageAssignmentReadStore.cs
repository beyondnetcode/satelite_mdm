namespace Mdm.Application.Services.Abstractions;

using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Services.DTOs;
using Mdm.Domain.Services;

/// <summary>Puerto de lectura de las asociaciones de los usos. Solo ve las del tenant de la petición (ADR-0010).</summary>
public interface IUsageAssignmentReadStore
{
    /// <summary>Todas las del uso, por empresa, unidad y «desde»; nulo si el servicio o el uso no existen.</summary>
    Task<IReadOnlyList<UsageAssignmentDto>?> ListAsync((Guid ServiceId, UsageKind Kind) usage, AssignmentDay day, CancellationToken ct);

    /// <summary>De todos los servicios, por código del servicio, clase del uso e <c>id</c>.</summary>
    Task<UsageAssignmentRows> SearchAsync(UsageAssignmentFilter filter, UsageAssignmentWindow window, CancellationToken ct);
}

/// <summary>Filtros de S-28 ya validados.</summary>
public sealed record UsageAssignmentFilter(AssignmentDay Day)
{
    public Guid? PartyId { get; init; }

    public string? BusinessUnitCode { get; init; }

    public UsageKind? Kind { get; init; }

    public AssignmentStatusFilter Status { get; init; }
}

/// <summary>Última fila vista.</summary>
public sealed record UsageAssignmentPosition(string ServiceCode, string UsageKind, Guid Id);

public sealed record UsageAssignmentWindow(int Take, UsageAssignmentPosition? After = null);

/// <summary>Filas leídas y la posición de la última, si hay más.</summary>
public sealed record UsageAssignmentRows(IReadOnlyList<UsageAssignmentSearchDto> Items, UsageAssignmentPosition? Last);

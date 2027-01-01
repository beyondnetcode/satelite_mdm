namespace Mdm.Application.Parties.Abstractions;

using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Parties;

/// <summary>Puerto de lectura de Party y sus catálogos. Solo ve las Parties del tenant de la petición (ADR-0010).</summary>
public interface IPartyReadStore
{
    Task<PartyDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct);

    Task<PartyRows> ListAsync(PartyFilter filter, PartyWindow window, CancellationToken ct);

    Task<IReadOnlyList<IdentifierSchemeDto>> ListIdentifierSchemesAsync(CancellationToken ct);

    Task<IReadOnlyList<PartyRoleTypeDto>> ListRoleTypesAsync(CancellationToken ct);

    Task<IReadOnlyList<ClassificationSchemeDto>> ListClassificationSchemesAsync(CancellationToken ct);

    /// <summary>Por nombre, con su regla de roles.</summary>
    Task<IReadOnlyList<RelationshipKindDto>> ListRelationshipKindsAsync(CancellationToken ct);

    Task<IReadOnlyList<EstablishmentKindDto>> ListEstablishmentKindsAsync(CancellationToken ct);

    /// <summary>C-26, por código.</summary>
    Task<IReadOnlyList<FillingSiteKindDto>> ListFillingSiteKindsAsync(CancellationToken ct);
}

/// <summary>Campo de orden de P-01; el <c>id</c> desempata siempre.</summary>
public enum PartySort
{
    Code,
    LegalName,
    CreatedAt,
    UpdatedAt,
}

/// <summary>Filtros de P-01 ya validados. <c>Day</c> es el día en que se evalúan las vigencias, que puede no ser hoy.</summary>
public sealed record PartyFilter(DateOnly Day, DateOnly Today)
{
    public IReadOnlyList<string> BusinessUnitCodes { get; init; } = [];

    public string? Search { get; init; }

    /// <summary>El texto buscado, normalizado como identificador; nulo si es demasiado corto para compararlo.</summary>
    public string? SearchIdentifier { get; init; }

    public IReadOnlyList<string> RoleTypeCodes { get; init; } = [];

    /// <summary>Estados admitidos; vacío, cualquiera.</summary>
    public IReadOnlyList<PartyStatus> Statuses { get; init; } = [];

    public PartyType? Type { get; init; }

    /// <summary>País del identificador primario vigente.</summary>
    public string? CountryCode { get; init; }

    public IdentifierKey? Identifier { get; init; }

    public DateTimeOffset? UpdatedSince { get; init; }

    public PartySort Sort { get; init; }

    public bool Descending { get; init; }

    public bool IncludeRoles { get; init; }
}

/// <summary>Última fila vista: el valor por el que se ordena y su id.</summary>
public sealed record PartyPosition(string Key, Guid Id);

/// <summary>Qué tramo se lee: tras una posición o saltando filas.</summary>
public sealed record PartyWindow(int Take, PartyPosition? After = null, int Skip = 0, bool WithTotal = false);

/// <summary>Filas leídas y la posición de la última.</summary>
public sealed record PartyRows(IReadOnlyList<PartySummaryDto> Items, PartyPosition? Last, int? TotalCount);

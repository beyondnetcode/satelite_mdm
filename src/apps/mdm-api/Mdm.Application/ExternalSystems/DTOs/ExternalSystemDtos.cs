namespace Mdm.Application.ExternalSystems.DTOs;

// La lectura tiene la forma del contrato API-MDM-002 (C-09 y C-35): la presentación la publica tal cual.

public sealed record ExternalSystemInstanceDto(string Code, string Name, bool IsActive);

/// <summary><c>AppliesTo</c>, en orden alfabético y nunca vacío.</summary>
public sealed record ExternalSystemObjectTypeDto(string Code, string Name, bool IsActive, IReadOnlyList<string> AppliesTo);

/// <summary>Sistema externo con sus instancias y sus tipos de objeto, por código.</summary>
public sealed record ExternalSystemDto(Guid Id, string Code, string Name, string? Description)
{
    public required string Origin { get; init; }

    public bool AcceptsReferences { get; init; }

    public IReadOnlyList<ExternalSystemInstanceDto> Instances { get; init; } = [];

    public IReadOnlyList<ExternalSystemObjectTypeDto> ObjectTypes { get; init; } = [];

    public bool IsActive { get; init; }

    public long Version { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }

    public required string CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

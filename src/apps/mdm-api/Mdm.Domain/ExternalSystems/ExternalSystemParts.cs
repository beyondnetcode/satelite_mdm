using System.Text.RegularExpressions;

namespace Mdm.Domain.ExternalSystems;

/// <summary>
/// Forma de los códigos del catálogo. El del sistema empieza por letra; el de una instancia o un tipo puede empezar por dígito y
/// conserva el guion (<c>PRD-100</c>).
/// </summary>
public static partial class ExternalSystemCodes
{
    /// <summary>Siglas de la suite (catálogo de sistemas de <c>organizacion_arch</c>): las únicas que admiten el origen INTERNAL.</summary>
    public static readonly IReadOnlySet<string> Suite = new HashSet<string> { "DT", "CNS", "TMS", "WMS", "MDM", "CMS", "YMS", "SIL", "UMS", "XMS" };

    public static string NormalizeSystem(string? value) => Separators().Replace(Upper(value), "_");

    public static string NormalizeEntry(string? value) => Spaces().Replace(Upper(value), "_");

    public static bool IsSystem(string value) => System().IsMatch(value);

    public static bool IsEntry(string value) => Entry().IsMatch(value);

    private static string Upper(string? value) => (value ?? string.Empty).Trim().ToUpperInvariant();

    [GeneratedRegex(@"[\s-]+", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Separators();

    [GeneratedRegex(@"\s+", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Spaces();

    [GeneratedRegex(@"\A[A-Z][A-Z0-9_]{1,49}\z", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex System();

    [GeneratedRegex(@"\A[A-Z0-9][A-Z0-9_-]{0,49}\z", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Entry();
}

/// <summary>Una instancia del sistema: un mandante o un entorno. Se desactiva; no se quita.</summary>
public sealed record ExternalSystemInstance(string Code, string Name, bool IsActive);

/// <summary>Un tipo de objeto del sistema y a qué objetos de MDM se aplica. Se desactiva; no se quita.</summary>
public sealed record ExternalSystemObjectType(string Code, string Name, bool IsActive, ExternalObjectKinds AppliesTo);

/// <summary>Datos editables de un sistema externo.</summary>
public sealed record ExternalSystemData(string Name, SystemOrigin Origin, bool AcceptsReferences)
{
    public string? Description { get; init; }

    public IReadOnlyList<ExternalSystemInstance> Instances { get; init; } = [];

    public IReadOnlyList<ExternalSystemObjectType> ObjectTypes { get; init; } = [];
}

/// <summary>Lo que hay que saber de un sistema para referirse a él desde otro dato.</summary>
public sealed record ExternalSystemState(bool IsActive, bool AcceptsReferences)
{
    /// <summary>Por qué no se puede; nulo si se puede. Sin estado, el tenant no tiene ese sistema.</summary>
    public static string? CheckReference(ExternalSystemState? system) => system switch
    {
        null => ExternalReferenceErrors.SystemUnknown,
        { IsActive: false } => ExternalReferenceErrors.SystemInactive,
        { AcceptsReferences: false } => ExternalReferenceErrors.SystemNotReferenceable,
        _ => null,
    };
}

/// <summary>Foto persistida de un sistema externo con sus instancias y sus tipos.</summary>
public sealed record ExternalSystemSnapshot(Guid Id, string Code, ExternalSystemData Data, ExternalSystemStatus Status)
{
    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }
}

/// <summary>Estado del sistema externo, inmutable: cada cambio produce una copia. El código no cambia nunca.</summary>
public sealed record ExternalSystemProps : IProps
{
    public required Guid Id { get; init; }

    public required SystemCode Code { get; init; }

    public required ExternalSystemDetails Details { get; init; }

    public required ExternalSystemStatus Status { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };

    internal static ExternalSystemProps From(ExternalSystemSnapshot snapshot) => new()
    {
        Id = snapshot.Id,
        Code = SystemCode.Create(snapshot.Code),
        Details = ExternalSystemDetails.Create(snapshot.Data),
        Status = snapshot.Status,
        Audit = AuditValueObject.Load(snapshot.Audit),
    };
}

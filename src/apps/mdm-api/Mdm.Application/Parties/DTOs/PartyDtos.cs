namespace Mdm.Application.Parties.DTOs;

using Mdm.Application.Locations.DTOs;

using System.Text.Json.Serialization;

// La lectura de Party tiene la forma del contrato API-MDM-002: la presentación la publica tal cual.

/// <summary>Identificador; <c>IsCurrent</c>, evaluado en el día de la consulta.</summary>
public sealed record PartyIdentifierDto(Guid IdentifierId, string CountryCode, string SchemeCode, string Value)
{
    public bool IsPrimary { get; init; }

    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public bool IsCurrent { get; init; }
}

/// <summary>Código y razón social de otra Party.</summary>
public sealed record PartyLabelDto(string Code, string LegalName);

/// <summary>Rol; <c>CompanyPartyId</c> nulo vale para todo el tenant.</summary>
public sealed record PartyRoleDto(Guid RoleId, string RoleTypeCode, string Status)
{
    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public bool IsCurrent { get; init; }

    public Guid? CompanyPartyId { get; init; }

    public PartyLabelDto? CompanyParty { get; init; }
}

public sealed record PartyClassificationDto(Guid ClassificationId, string SchemeCode, string Value)
{
    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public bool IsCurrent { get; init; }
}

public sealed record EstablishmentPurposeDto(string PurposeCode, bool IsDefault);

/// <summary>
/// Dirección. <c>FormattedLines</c> la trae escrita como en su país. <c>Ubigeo</c>, <c>Department</c>, <c>Province</c> y
/// <c>District</c> no se guardan: se calculan del lugar, por los consumidores que aún los leen (G-615).
/// </summary>
public sealed record AddressDto(string Line1, string CountryCode)
{
    public string? Line2 { get; init; }

    public Guid? GeoPlaceId { get; init; }

    public AddressPlaceDto? GeoPlace { get; init; }

    public string? LocalityText { get; init; }

    public string? AdministrativeAreaText { get; init; }

    public IReadOnlyList<string> FormattedLines { get; init; } = [];

    public string? Ubigeo { get; init; }

    public string? Department { get; init; }

    public string? Province { get; init; }

    public string? District { get; init; }

    public string? PostalCode { get; init; }

    public string? Reference { get; init; }
}

public sealed record EstablishmentDto(Guid Id, Guid PartyId, string Code, string KindCode, string Name)
{
    public string? TaxEstablishmentCode { get; init; }

    public bool IsPrincipal { get; init; }

    public bool IsActive { get; init; }

    public bool IsClosed { get; init; }

    public DateTimeOffset? ClosedAt { get; init; }

    public string? ClosedBy { get; init; }

    /// <summary>Su ubicación; nula en una sede que aún guarda su propia dirección.</summary>
    public Guid? LocationId { get; init; }

    public LocationRefDto? Location { get; init; }

    /// <summary>La de su ubicación o, si no la tiene, la propia.</summary>
    public required AddressDto Address { get; init; }

    public IReadOnlyList<EstablishmentPurposeDto> Purposes { get; init; } = [];

    /// <summary>Sus lugares de llenado en cualquier estado, por código.</summary>
    public IReadOnlyList<FillingSiteDto> FillingSites { get; init; } = [];
}

/// <summary>Ficha completa (P-03).</summary>
public sealed record PartyDto(Guid Id, string Type, string Code, string LegalName, string? TradeName, string Status, long Version)
{
    public IReadOnlyList<PartyIdentifierDto> Identifiers { get; init; } = [];

    public IReadOnlyList<PartyRoleDto> Roles { get; init; } = [];

    public IReadOnlyList<PartyClassificationDto> Classifications { get; init; } = [];

    public IReadOnlyList<EstablishmentDto> Establishments { get; init; } = [];

    /// <summary>Todas sus unidades de negocio, también las terminadas, evaluadas hoy.</summary>
    public IReadOnlyList<PartyBusinessUnitDto> BusinessUnits { get; init; } = [];

    /// <summary>La ubicación necesita Geografía: siempre nula.</summary>
    public object? Location { get; }

    public required DateTimeOffset CreatedAt { get; init; }

    public required string CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Fila del listado (P-01).</summary>
public sealed record PartySummaryDto(Guid Id, string Type, string Code, string LegalName, string? TradeName, string Status, long Version)
{
    public PartyIdentifierDto? PrimaryIdentifier { get; init; }

    public IReadOnlyList<string> CurrentRoleTypeCodes { get; init; } = [];

    public DateTimeOffset? UpdatedAt { get; init; }

    /// <summary>Todos los roles; solo con <c>include=roles</c>.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<PartyRoleDto>? Roles { get; init; }
}

/// <summary>Página por cursor o, en la forma obsoleta, por desplazamiento con total.</summary>
public sealed record PartyPageDto(IReadOnlyList<PartySummaryDto> Items, string? NextCursor, bool HasMore)
{
    public int? TotalCount { get; init; }
}

/// <summary>Lo común de una fila de catálogo.</summary>
public abstract record PartyCatalogDto(string Code, string Name, bool IsActive);

public sealed record IdentifierSchemeDto(string Code, string Name, bool IsActive) : PartyCatalogDto(Code, Name, IsActive)
{
    public required string CountryCode { get; init; }

    public string? IssuingAuthority { get; init; }

    public string? Pattern { get; init; }

    public int MinLength { get; init; }

    public int MaxLength { get; init; }

    public string? FormatHint { get; init; }

    public string? Example { get; init; }

    public bool IsFiscal { get; init; }

    public string? Iso6523Icd { get; init; }

    public IReadOnlyList<string> AllowedPartyTypes { get; init; } = [];

    public long Version { get; init; }

    public DateTimeOffset CreatedAt { get; init; }

    public string CreatedBy { get; init; } = string.Empty;

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

public sealed record PartyRoleTypeDto(string Code, string Name, bool IsActive) : PartyCatalogDto(Code, Name, IsActive)
{
    public string? Description { get; init; }

    public string? UnEdifact3035Code { get; init; }

    public IReadOnlyList<string> AllowedPartyTypes { get; init; } = [];

    public bool RequiresFiscalIdentifier { get; init; }

    public string Nature { get; init; } = string.Empty;

    public bool AllowsBusinessUnits { get; init; }

    public long Version { get; init; }

    public DateTimeOffset CreatedAt { get; init; }

    public string CreatedBy { get; init; } = string.Empty;

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

public sealed record ClassificationValueDto(string Code, string Name, bool IsActive);

public sealed record ClassificationSchemeDto(string Code, string Name, bool IsActive, IReadOnlyList<ClassificationValueDto> Values)
    : PartyCatalogDto(Code, Name, IsActive);

public sealed record EstablishmentKindDto(string Code, string Name, bool IsActive, bool IsSupported) : PartyCatalogDto(Code, Name, IsActive);

/// <summary>Tipo de lugar de llenado (C-26).</summary>
public sealed record FillingSiteKindDto(string Code, string Name, bool IsActive) : PartyCatalogDto(Code, Name, IsActive);

/// <summary>Tipo de relación (C-04), con los roles de los que cada extremo debe tener alguno; una lista vacía admite a cualquier socio.</summary>
public sealed record RelationshipKindDto(string Code, string Name, bool IsActive) : PartyCatalogDto(Code, Name, IsActive)
{
    public string FromLabel { get; init; } = string.Empty;

    public string ToLabel { get; init; } = string.Empty;

    public IReadOnlyList<string> FromRoleTypeCodes { get; init; } = [];

    public IReadOnlyList<string> ToRoleTypeCodes { get; init; } = [];

    public bool FromRoleRequired { get; init; }

    public bool ToRoleRequired { get; init; }

    public long Version { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

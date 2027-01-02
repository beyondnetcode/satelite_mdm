namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>
/// Fila del agregado Party. Lleva el tenant en la propia fila, también en las partes: la unicidad del identificador es por tenant
/// (<c>INV-PTY-02</c>) y las claves foráneas compuestas impiden apuntar a la Party de otro.
/// </summary>
public interface ITenantOwnedRecord
{
    Guid TenantId { get; }
}

/// <summary>Fila de <c>mdm.Parties</c>.</summary>
public sealed class PartyRecord : AuditedRecord, ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public byte TypeId { get; set; }

    public string Code { get; set; } = string.Empty;

    public string LegalName { get; set; } = string.Empty;

    public string? TradeName { get; set; }

    public byte StatusId { get; set; }

    public long Version { get; set; }

    public List<PartyIdentifierRecord> Identifiers { get; set; } = [];

    public List<PartyRoleRecord> Roles { get; set; } = [];

    public List<PartyClassificationRecord> Classifications { get; set; } = [];

    public List<EstablishmentRecord> Establishments { get; set; } = [];

    public List<PartyBusinessUnitRecord> BusinessUnits { get; set; } = [];

    public List<FillingSiteRecord> FillingSites { get; set; } = [];
}

/// <summary>Una parte de la Party con identidad propia.</summary>
public abstract class PartyPartRecord : ITenantOwnedRecord
{
    public Guid Id { get; set; }

    public Guid TenantId { get; set; }

    public Guid PartyId { get; set; }
}

/// <summary>Una parte con vigencia en fechas civiles.</summary>
public abstract class DatedPartRecord : PartyPartRecord
{
    public DateOnly ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }
}

/// <summary>Fila de <c>mdm.PartyIdentifiers</c>.</summary>
public sealed class PartyIdentifierRecord : DatedPartRecord
{
    public string CountryCode { get; set; } = string.Empty;

    public string SchemeCode { get; set; } = string.Empty;

    public string Value { get; set; } = string.Empty;

    public bool IsPrimary { get; set; }
}

/// <summary>Fila de <c>mdm.PartyRoles</c>. Sin <c>CompanyPartyId</c> el rol vale para todo el tenant (D-074).</summary>
public sealed class PartyRoleRecord : DatedPartRecord
{
    public string RoleTypeCode { get; set; } = string.Empty;

    public byte StatusId { get; set; }

    public Guid? CompanyPartyId { get; set; }
}

/// <summary>Fila de <c>mdm.PartyClassifications</c>.</summary>
public sealed class PartyClassificationRecord : DatedPartRecord
{
    public string SchemeCode { get; set; } = string.Empty;

    public string ValueCode { get; set; } = string.Empty;
}

/// <summary>Fila de <c>mdm.Establishments</c>, con su dirección.</summary>
public sealed class EstablishmentRecord : PartyPartRecord
{
    public string Code { get; set; } = string.Empty;

    public string KindCode { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string? TaxEstablishmentCode { get; set; }

    public bool IsPrincipal { get; set; }

    public bool IsActive { get; set; }

    public bool IsClosed { get; set; }

    public DateTimeOffset? ClosedAt { get; set; }

    public string? ClosedBy { get; set; }

    /// <summary>Su ubicación. Con ella, las columnas de dirección van nulas: la dirección está allí.</summary>
    public Guid? LocationId { get; set; }

    public string? AddressLine1 { get; set; }

    public string? AddressLine2 { get; set; }

    public string? AddressCountryCode { get; set; }

    public Guid? GeoPlaceId { get; set; }

    /// <summary>Cuándo se le puso ese lugar. Nulo sin lugar o si es anterior a que se guardara (G-768).</summary>
    public DateTimeOffset? PlacedAt { get; set; }

    public string? LocalityText { get; set; }

    public string? AdministrativeAreaText { get; set; }

    public string? PostalCode { get; set; }

    public string? AddressReference { get; set; }

    public List<EstablishmentPurposeRecord> Purposes { get; set; } = [];
}

/// <summary>Fila de <c>mdm.EstablishmentPurposes</c>: un uso de la dirección de la sede.</summary>
public sealed class EstablishmentPurposeRecord : ITenantOwnedRecord
{
    public Guid EstablishmentId { get; set; }

    public byte PurposeId { get; set; }

    public Guid TenantId { get; set; }

    public bool IsDefault { get; set; }
}

/// <summary>Lo común de un catálogo de Party: código, nombre y si se ofrece.</summary>
public abstract class PartyCatalogRecord : AuditedRecord, IPlatformRecord
{
    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public bool IsActive { get; set; }

    public long Version { get; set; }
}

/// <summary>Fila de <c>mdm.IdentifierSchemes</c> (C-01).</summary>
public sealed class IdentifierSchemeRecord : PartyCatalogRecord
{
    public string CountryCode { get; set; } = string.Empty;

    public string? IssuingAuthority { get; set; }

    public string? Pattern { get; set; }

    public byte MinLength { get; set; }

    public byte MaxLength { get; set; }

    public string? FormatHint { get; set; }

    public string? Example { get; set; }

    public bool IsFiscal { get; set; }

    public string? Iso6523Icd { get; set; }

    public bool AllowsOrganization { get; set; }

    public bool AllowsPerson { get; set; }
}

/// <summary>Fila de <c>mdm.PartyRoleTypes</c> (C-02).</summary>
public sealed class PartyRoleTypeRecord : PartyCatalogRecord
{
    public string? Description { get; set; }

    public string? UnEdifact3035Code { get; set; }

    public bool AllowsOrganization { get; set; }

    public bool AllowsPerson { get; set; }

    public bool RequiresFiscalIdentifier { get; set; }

    public byte NatureId { get; set; }

    public bool AllowsBusinessUnits { get; set; }
}

/// <summary>Fila de <c>mdm.PartyClassificationSchemes</c> (C-37).</summary>
public sealed class PartyClassificationSchemeRecord : PartyCatalogRecord
{
    public List<PartyClassificationValueRecord> Values { get; set; } = [];
}

/// <summary>Fila de <c>mdm.PartyClassificationValues</c>.</summary>
public sealed class PartyClassificationValueRecord : IPlatformRecord
{
    public string SchemeCode { get; set; } = string.Empty;

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public bool IsActive { get; set; }

    public short Position { get; set; }
}

/// <summary>Fila de <c>mdm.EstablishmentKinds</c>.</summary>
public sealed class EstablishmentKindRecord : PartyCatalogRecord
{
    public bool IsSupported { get; set; }
}

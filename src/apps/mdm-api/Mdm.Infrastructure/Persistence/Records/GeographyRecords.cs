namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>Fila de <c>mdm_geo.GeoPlaces</c>: un lugar de cualquier país y nivel (MD-MDM-003 §5.1).</summary>
public sealed class GeoPlaceRecord : AuditedRecord, IPlatformRecord
{
    public Guid Id { get; set; }

    public byte TypeId { get; set; }

    /// <summary>Lugar de tipo país al que pertenece; en el país, él mismo.</summary>
    public Guid CountryPlaceId { get; set; }

    public Guid? ParentId { get; set; }

    /// <summary>0 en el país y de 1 a 6 en una división; nulo en localidades y lugares de comercio.</summary>
    public byte? LevelOrder { get; set; }

    public string PathSegment { get; set; } = string.Empty;

    public string Path { get; set; } = string.Empty;

    public byte Depth { get; set; }

    public string OfficialName { get; set; } = string.Empty;

    public string NormalizedName { get; set; } = string.Empty;

    public byte StatusId { get; set; }

    /// <summary>Nulo si la fuente no dice desde cuándo existe.</summary>
    public DateOnly? ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public long Version { get; set; }

    /// <summary>Punto que publica la fuente, con su precisión y su origen.</summary>
    public decimal? Latitude { get; set; }

    public decimal? Longitude { get; set; }

    public byte? PointPrecisionId { get; set; }

    public Guid? PointSourceLicenseId { get; set; }

    public string? PointSourceVersion { get; set; }

    /// <summary>Solo en un lugar de comercio, como los tres siguientes.</summary>
    public byte? UneceStatusId { get; set; }

    public DateOnly? UneceStatusDate { get; set; }

    public string? IataCode { get; set; }

    public byte? TradeOriginId { get; set; }

    public SourceLicenseRecord? PointSource { get; set; }

    public List<TradeLocationFunctionRecord> Functions { get; set; } = [];

    public List<GeoPlaceNameRecord> Names { get; set; } = [];

    public List<OfficialCodeRecord> Codes { get; set; } = [];

    /// <summary>Solo en uno histórico: los que quedaron en su lugar.</summary>
    public List<GeoPlaceSuccessorRecord> Successors { get; set; } = [];
}

/// <summary>Fila de <c>mdm_geo.TradeLocationFunctions</c>: una función UNECE de un lugar de comercio.</summary>
public sealed class TradeLocationFunctionRecord : IPlatformRecord
{
    public Guid GeoPlaceId { get; set; }

    /// <summary>El carácter que publica UNECE.</summary>
    public string FunctionCode { get; set; } = string.Empty;
}

/// <summary>Fila de <c>mdm_geo.GeoPlaceNames</c>.</summary>
public sealed class GeoPlaceNameRecord : AuditedRecord, IPlatformRecord
{
    public Guid Id { get; set; }

    public Guid GeoPlaceId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string NormalizedName { get; set; } = string.Empty;

    public string LanguageCode { get; set; } = string.Empty;

    public byte KindId { get; set; }

    public bool IsPreferred { get; set; }

    public DateOnly? ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public Guid SourceLicenseId { get; set; }

    public string? SourceVersion { get; set; }

    public SourceLicenseRecord Source { get; set; } = null!;
}

/// <summary>Fila de <c>mdm_geo.OfficialCodes</c>: el código de un lugar en un esquema.</summary>
public sealed class OfficialCodeRecord : AuditedRecord, IPlatformRecord
{
    public Guid Id { get; set; }

    public Guid GeoPlaceId { get; set; }

    public Guid SchemeId { get; set; }

    public string Value { get; set; } = string.Empty;

    public DateOnly? ValidFrom { get; set; }

    public DateOnly? ValidTo { get; set; }

    public Guid SourceLicenseId { get; set; }

    public string? SourceVersion { get; set; }

    public CodeSchemeRecord Scheme { get; set; } = null!;

    public SourceLicenseRecord Source { get; set; } = null!;
}

/// <summary>Fila de <c>mdm_geo.CodeSchemes</c>: quién asigna un código, a qué y con qué forma.</summary>
public sealed class CodeSchemeRecord : AuditedRecord, IPlatformRecord
{
    public Guid Id { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string Authority { get; set; } = string.Empty;

    public string? Description { get; set; }

    /// <summary>Nulo si el esquema es de todos los países.</summary>
    public Guid? CountryPlaceId { get; set; }

    public bool AppliesToCountry { get; set; }

    public bool AppliesToAdministrativeDivision { get; set; }

    public bool AppliesToLocality { get; set; }

    public bool AppliesToTradeLocation { get; set; }

    public string ValuePattern { get; set; } = string.Empty;

    public byte MaxLength { get; set; }

    public byte PrefixRuleId { get; set; }

    public bool IsCanonical { get; set; }

    public Guid DefaultSourceLicenseId { get; set; }

    public bool IsActive { get; set; }

    public long Version { get; set; }
}

/// <summary>Fila de <c>mdm_geo.SourceLicenses</c>: una fuente y lo que deja hacer con sus datos.</summary>
public sealed class SourceLicenseRecord : AuditedRecord, IPlatformRecord
{
    public Guid Id { get; set; }

    public string Code { get; set; } = string.Empty;

    public string Authority { get; set; } = string.Empty;

    public string LicenseName { get; set; } = string.Empty;

    public string? LicenseUrl { get; set; }

    public string? AttributionText { get; set; }

    public byte RedistributionId { get; set; }

    public DateOnly? ConfirmedOn { get; set; }

    public string? EvidenceRef { get; set; }

    /// <summary>La licencia permite conservar el dato sin plazo, comprobado. En falso: no lo permite o nadie lo comprobó.</summary>
    public bool PermitsStorage { get; set; }

    public long Version { get; set; }
}

/// <summary>Fila de <c>mdm_geo.CountryTerritorialSchemas</c>: existe solo si alguien declaró la escalera del país.</summary>
public sealed class CountryTerritorialSchemaRecord : AuditedRecord, IPlatformRecord
{
    public Guid CountryId { get; set; }

    public bool UsesPostalCode { get; set; }

    public string? PostalCodePattern { get; set; }

    public long Version { get; set; }

    public List<CountryTerritorialLevelRecord> Levels { get; set; } = [];
}

/// <summary>Fila de <c>mdm_geo.AddressFormats</c>: existe solo si el país declaró cómo escribe sus direcciones (ADR-MDM-002 D14).</summary>
public sealed class AddressFormatRecord : AuditedRecord, IPlatformRecord
{
    public Guid CountryId { get; set; }

    public long Version { get; set; }

    public List<AddressFormatFieldRecord> Fields { get; set; } = [];
}

/// <summary>Fila de <c>mdm_geo.AddressFormatFields</c>: una parte de la dirección, su línea y su lugar en ella.</summary>
public sealed class AddressFormatFieldRecord : IPlatformRecord
{
    public Guid CountryId { get; set; }

    public byte FieldId { get; set; }

    public byte LineNumber { get; set; }

    public byte Position { get; set; }

    public bool IsRequired { get; set; }

    public string Label { get; set; } = string.Empty;
}

/// <summary>Fila de <c>mdm_geo.CountryTerritorialLevels</c>: un nivel con su nombre en el país y el esquema que lo codifica.</summary>
public sealed class CountryTerritorialLevelRecord : AuditedRecord, IPlatformRecord
{
    public Guid Id { get; set; }

    public Guid CountryId { get; set; }

    public byte LevelOrder { get; set; }

    public string CanonicalLabel { get; set; } = string.Empty;

    public string LocalLabel { get; set; } = string.Empty;

    public Guid CanonicalSchemeId { get; set; }

    public bool IsAddressLevel { get; set; }

    public CodeSchemeRecord Scheme { get; set; } = null!;
}

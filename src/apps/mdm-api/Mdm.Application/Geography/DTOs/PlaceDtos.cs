namespace Mdm.Application.Geography.DTOs;

using Mdm.Application.Reference.DTOs;

/// <summary>Un código oficial y su esquema.</summary>
public sealed record CodeRefDto(string SchemeCode, string Value);

/// <summary>De qué fuente, y de qué edición suya, viene un dato.</summary>
public sealed record SourceRefDto(string Code, string? Version);

/// <summary>Qué permite la licencia de la fuente; los literales son los del contrato.</summary>
public sealed record LicenseDto(string Redistribution, string? AttributionText);

/// <summary>Código oficial de un lugar. <c>ValidFrom</c> es nulo si la fuente no dice desde cuándo.</summary>
public sealed record OfficialCodeDto(
    Guid Id,
    string SchemeCode,
    string Value,
    string Authority,
    bool IsCanonical,
    DateOnly? ValidFrom,
    DateOnly? ValidTo,
    bool IsCurrent,
    SourceRefDto Source,
    LicenseDto License);

/// <summary>Nombre de un lugar en un idioma.</summary>
public sealed record PlaceNameDto(
    Guid Id,
    string Name,
    string LanguageCode,
    string Kind,
    bool IsPreferred,
    DateOnly? ValidFrom,
    DateOnly? ValidTo,
    bool IsCurrent,
    SourceRefDto Source,
    LicenseDto License);

/// <summary>Lo mínimo de un lugar: así se cita como antepasado.</summary>
public sealed record PlaceRefDto(Guid Id, string Type, string Status, int? Level, string OfficialName, CodeRefDto? CanonicalCode);

/// <summary>Un lugar y sus antepasados, de la raíz al padre.</summary>
public sealed record PlaceNodeDto(PlaceRefDto Self, string CountryCode, Guid? ParentId, string Path, IReadOnlyList<PlaceRefDto> Ancestors, long Version)
{
    private const string Separator = " › ";

    /// <summary>Del lugar al país, como se lee una dirección: «Miraflores › Lima › Lima › Perú».</summary>
    public string DisplayPath => string.Join(Separator, Ancestors.Append(Self).Reverse().Select(p => p.OfficialName));
}

/// <summary>Lugar en la lista; <c>MatchedName</c> es el nombre que coincidió, si no es el oficial.</summary>
public sealed record PlaceSummaryDto(PlaceNodeDto Node, string? MatchedName)
{
    /// <summary>Solo en un lugar de comercio.</summary>
    public TradeLocationDto? TradeLocation { get; init; }
}

/// <summary>Lo que UN/LOCODE dice de un lugar de comercio. <c>UsableInTradeDocuments</c> se deriva (RN-GEO-08). <c>UneceStatus</c> es nulo si UNECE lo publica sin estado.</summary>
public sealed record TradeLocationDto(string UnLocode, IReadOnlyList<string> Functions, string? UneceStatus, DateOnly? UneceStatusDate, string? IataCode)
{
    public bool UsableInTradeDocuments { get; init; }

    public required string Origin { get; init; }
}

/// <summary>Coordenada publicada de un lugar, con lo exacta que es y de dónde salió.</summary>
public sealed record GeoReferenceDto(decimal Latitude, decimal Longitude, string Precision, SourceRefDto Source, LicenseDto License);

/// <summary>Una sucesión en la que participa un lugar y su papel en ella.</summary>
public sealed record SuccessionRefDto(Guid SuccessionId, string Type, string Status, string Role, DateOnly EffectiveOn);

/// <summary>Ficha de un lugar.</summary>
public sealed record PlaceDto(
    PlaceNodeDto Node,
    string? LevelLabel,
    DateOnly? ValidFrom,
    DateOnly? ValidTo,
    bool IsCurrent,
    AuditDto Audit)
{
    public IReadOnlyList<PlaceNameDto> Names { get; init; } = [];

    public IReadOnlyList<OfficialCodeDto> Codes { get; init; } = [];

    /// <summary>Solo con <c>Full</c>; las rechazadas no salen.</summary>
    public IReadOnlyList<SuccessionRefDto> Successions { get; init; } = [];

    /// <summary>Solo en un lugar histórico: los que quedaron en su lugar.</summary>
    public IReadOnlyList<PlaceRefDto> Successors { get; init; } = [];

    public int ChildCount { get; init; }

    /// <summary>Solo en un lugar de comercio.</summary>
    public TradeLocationDto? TradeLocation { get; init; }

    /// <summary>Solo con <c>Full</c> y si la fuente la publica.</summary>
    public GeoReferenceDto? GeoReference { get; init; }
}

/// <summary>Un código encontrado y el lugar que lo tiene o lo tuvo.</summary>
public sealed record PlaceCodeMatchDto(Guid PlaceId, OfficialCodeDto Code);

/// <summary>
/// PL-02: el lugar y el código que lo encontró, que puede estar vencido. Si el código es de varios lugares, no hay ninguno de los
/// dos y <c>CandidateSchemes</c> dice entre qué esquemas elegir.
/// </summary>
public sealed record PlaceResolutionDto(PlaceDto? Place, OfficialCodeDto? MatchedCode)
{
    public IReadOnlyList<string> CandidateSchemes { get; init; } = [];

    public static PlaceResolutionDto Ambiguous(IReadOnlyList<string> schemes) => new(null, null) { CandidateSchemes = schemes };
}

/// <summary>Un nivel de la escalera de un país, con su nombre local y cuántos lugares tiene.</summary>
public sealed record TerritorialLevelDto(
    int Order, string CanonicalLabel, string LocalLabel, string CanonicalSchemeCode, bool IsAddressLevel, int PlaceCount);

/// <summary>Escalera de niveles y política postal de un país (CO-05).</summary>
public sealed record TerritorialSchemaDto(
    string CountryCode,
    IReadOnlyList<TerritorialLevelDto> Levels,
    bool UsesPostalCode,
    string? PostalCodePattern,
    long Version,
    AuditDto Audit);

/// <summary>Un esquema de códigos: quién asigna el código, a qué lugares y con qué forma. Sin país, vale para todos (SC-01).</summary>
public sealed record CodeSchemeDto(string Code, string Name, string Authority, string? CountryCode)
{
    public string? Description { get; init; }

    public IReadOnlyList<string> AppliesTo { get; init; } = [];

    public required string ValuePattern { get; init; }

    public int MaxLength { get; init; }

    public required string PrefixRule { get; init; }

    /// <summary>El que da nombre a cada lugar en su país.</summary>
    public bool IsCanonical { get; init; }

    public required string DefaultSourceCode { get; init; }

    public bool IsActive { get; init; }

    /// <summary>Cuántos códigos hay cargados.</summary>
    public int CodeCount { get; init; }

    public long Version { get; init; }
}

/// <summary>Una fuente de datos y lo que su licencia deja hacer con ellos (SL-01).</summary>
public sealed record SourceDto(string Code, string Authority, string LicenseName, string Redistribution)
{
    public string? LicenseUrl { get; init; }

    public string? AttributionText { get; init; }

    public DateOnly? ConfirmedOn { get; init; }

    public string? EvidenceRef { get; init; }

    public long Version { get; init; }
}

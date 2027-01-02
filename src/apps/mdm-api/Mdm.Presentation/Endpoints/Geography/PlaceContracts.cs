using System.Text.Json.Serialization;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Geography;

namespace Mdm.Presentation.Endpoints.Geography;

/// <summary>Código oficial publicado (<c>OfficialCode</c> de API-MDM-003).</summary>
public sealed record OfficialCodeResponse(
    Guid CodeId,
    string SchemeCode,
    string Value,
    string Authority,
    bool IsCanonical,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateOnly? ValidFrom,
    DateOnly? ValidTo,
    bool IsCurrent,
    SourceRefDto Source,
    LicenseDto License)
{
    public static OfficialCodeResponse From(OfficialCodeDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        return new OfficialCodeResponse(
            dto.Id, dto.SchemeCode, dto.Value, dto.Authority, dto.IsCanonical, dto.ValidFrom, dto.ValidTo, dto.IsCurrent, dto.Source, dto.License);
    }
}

/// <summary>Nombre publicado (<c>PlaceNameItem</c>).</summary>
public sealed record PlaceNameResponse(
    Guid NameId,
    string Name,
    string LanguageCode,
    string Kind,
    bool IsPreferred,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateOnly? ValidFrom,
    DateOnly? ValidTo,
    bool IsCurrent,
    SourceRefDto Source,
    LicenseDto License)
{
    public static PlaceNameResponse From(PlaceNameDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        return new PlaceNameResponse(
            dto.Id, dto.Name, dto.LanguageCode, dto.Kind, dto.IsPreferred, dto.ValidFrom, dto.ValidTo, dto.IsCurrent, dto.Source, dto.License);
    }
}

/// <summary>Lugar en la lista (<c>PlaceSummary</c>); con <c>view=path</c>, además sus antepasados.</summary>
public sealed record PlaceSummaryResponse(
    Guid Id,
    string Type,
    string Status,
    string CountryCode,
    int? Level,
    string OfficialName,
    string? MatchedName,
    CodeRefDto? CanonicalCode,
    Guid? ParentId,
    string Path,
    string DisplayPath,
    long Version)
{
    /// <summary>Sin clientes de distribución externa (G-623), nunca se omite nada.</summary>
    public IReadOnlyList<string> RedactedSchemes { get; init; } = [];

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<PlaceRefDto>? Ancestors { get; init; }

    /// <summary>Solo en un puerto u otro lugar de comercio.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public TradeLocationResponse? TradeLocation { get; init; }

    public static PlaceSummaryResponse From(PlaceSummaryDto dto, bool withAncestors)
    {
        ArgumentNullException.ThrowIfNull(dto);
        var (node, self) = (dto.Node, dto.Node.Self);
        return new PlaceSummaryResponse(
            self.Id, self.Type, self.Status, node.CountryCode, self.Level, self.OfficialName, dto.MatchedName, self.CanonicalCode, node.ParentId, node.Path,
            node.DisplayPath, node.Version)
        {
            Ancestors = withAncestors ? node.Ancestors : null,
            TradeLocation = TradeLocationResponse.From(dto.TradeLocation),
        };
    }
}

/// <summary>
/// Atributos de un lugar de comercio (<c>TradeLocationInfo</c>). Los lugares propios <c>ORG-SITE</c> aún no se construyen: sus campos van nulos.
/// </summary>
public sealed record TradeLocationResponse(
    string UnLocode, IReadOnlyList<string> Functions, string? UneceStatus, DateOnly? UneceStatusDate, string? IataCode, bool UsableInTradeDocuments, string Origin)
{
    public string? SiteCode { get; init; }

    public string? SiteKind { get; init; }

    public int SiteCount { get; init; }

    public static TradeLocationResponse? From(TradeLocationDto? dto) => dto is null
        ? null
        : new TradeLocationResponse(dto.UnLocode, dto.Functions, dto.UneceStatus, dto.UneceStatusDate, dto.IataCode, dto.UsableInTradeDocuments, dto.Origin);
}

/// <summary>TL-03 y TL-07: la vista <c>path</c> del lugar con sus atributos de comercio.</summary>
public sealed record TradeLocationDetailResponse(PlaceDto Place) : PlacePathResponse(Place)
{
    public TradeLocationResponse? TradeLocation { get; } = TradeLocationResponse.From(Place.TradeLocation);
}

/// <summary>Ficha en vista <c>minimal</c>.</summary>
public record PlaceMinimalResponse(PlaceNodeDto Node)
{
    [JsonIgnore]
    public PlaceNodeDto Node { get; } = Node;

    public Guid Id => Node.Self.Id;

    public string Type => Node.Self.Type;

    public string Status => Node.Self.Status;

    public string CountryCode => Node.CountryCode;

    public int? Level => Node.Self.Level;

    public string OfficialName => Node.Self.OfficialName;

    public CodeRefDto? CanonicalCode => Node.Self.CanonicalCode;

    public long Version => Node.Version;
}

/// <summary>Ficha en vista <c>path</c>: añade la jerarquía y la vigencia.</summary>
public record PlacePathResponse(PlaceDto Place) : PlaceMinimalResponse(Place.Node)
{
    [JsonIgnore]
    public PlaceDto Place { get; } = Place;

    public string? LevelLabel => Place.LevelLabel;

    public Guid? ParentId => Node.ParentId;

    public string Path => Node.Path;

    public string DisplayPath => Node.DisplayPath;

    public IReadOnlyList<PlaceRefDto> Ancestors => Node.Ancestors;

    /// <summary>Se omite si la fuente no dice desde cuándo.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateOnly? ValidFrom => Place.ValidFrom;

    public DateOnly? ValidTo => Place.ValidTo;

    public bool IsCurrent => Place.IsCurrent;
}

/// <summary>Ficha en vista <c>full</c>: añade nombres, códigos y auditoría.</summary>
public sealed record PlaceFullResponse(PlaceDto Place) : PlacePathResponse(Place)
{
    public IReadOnlyList<PlaceNameResponse> Names { get; } = [.. Place.Names.Select(PlaceNameResponse.From)];

    public IReadOnlyList<OfficialCodeResponse> Codes { get; } = [.. Place.Codes.Select(OfficialCodeResponse.From)];

    public GeoReferenceDto? GeoReference => Place.GeoReference;

    public TradeLocationResponse? TradeLocation { get; } = TradeLocationResponse.From(Place.TradeLocation);

    public IReadOnlyList<SuccessionRefDto> Successions => Place.Successions;

    public int ChildCount => Place.ChildCount;

    /// <summary>La más restrictiva de las de sus nombres y códigos.</summary>
    public LicenseDto? License { get; } = Place.Names.Select(n => n.License).Concat(Place.Codes.Select(c => c.License)).MinBy(OpennessOf);

    public IReadOnlyList<string> RedactedSchemes { get; } = [];

    public DateTimeOffset? CreatedAt => Place.Audit.CreatedAt;

    public string? CreatedBy => Place.Audit.CreatedBy;

    public DateTimeOffset? UpdatedAt => Place.Audit.UpdatedAt;

    public string? UpdatedBy => Place.Audit.UpdatedBy;

    private static int OpennessOf(LicenseDto license)
    {
        if (license.Redistribution == Redistribution.InternalOnly.Name)
        {
            return 0;
        }

        return license.Redistribution == Redistribution.RedistributableWithAttribution.Name ? 1 : 2;
    }
}

/// <summary>Cómo se encontró el lugar de PL-02. <c>Successors</c>, los que quedaron en el sitio de uno histórico.</summary>
public sealed record ResolutionResponse(OfficialCodeResponse MatchedCode, string PlaceStatus)
{
    public IReadOnlyList<PlaceRefDto> Successors { get; init; } = [];
}

/// <summary><c>PlaceResolution</c>; <c>Place</c> va en la vista que se pidió.</summary>
public sealed record PlaceResolutionResponse(object Place, ResolutionResponse Resolution);

/// <summary>Escalera territorial publicada (<c>TerritorialSchema</c>).</summary>
public sealed record TerritorialSchemaDetailResponse(
    string CountryCode,
    IReadOnlyList<TerritorialLevelDto> Levels,
    bool UsesPostalCode,
    string? PostalCodePattern,
    long Version,
    DateTimeOffset? CreatedAt,
    string? CreatedBy,
    DateTimeOffset? UpdatedAt,
    string? UpdatedBy)
{
    public static TerritorialSchemaDetailResponse From(TerritorialSchemaDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        AuditDto audit = dto.Audit;
        return new TerritorialSchemaDetailResponse(
            dto.CountryCode, dto.Levels, dto.UsesPostalCode, dto.PostalCodePattern, dto.Version, audit.CreatedAt, audit.CreatedBy, audit.UpdatedAt, audit.UpdatedBy);
    }
}

/// <summary>Formato de dirección de un país (CO-08). <c>Labels</c> nombra cada parte como se llama allí.</summary>
public sealed record AddressFormatResponse(
    string CountryCode,
    bool IsGeneric,
    IReadOnlyList<IReadOnlyList<string>> LineOrder,
    IReadOnlyList<string> RequiredFields,
    IReadOnlyDictionary<string, string> Labels,
    long Version)
{
    public static AddressFormatResponse From(AddressFormatDto dto)
    {
        ArgumentNullException.ThrowIfNull(dto);
        return new AddressFormatResponse(
            dto.CountryCode,
            dto.IsGeneric,
            [.. dto.Format.Lines.Select(line => (IReadOnlyList<string>)[.. line.Select(f => f.Name)])],
            [.. dto.Format.Fields.Where(f => f.IsRequired).Select(f => f.Field.Name)],
            dto.Format.Fields.ToDictionary(f => f.Field.Name, f => f.Label),
            dto.Version);
    }
}

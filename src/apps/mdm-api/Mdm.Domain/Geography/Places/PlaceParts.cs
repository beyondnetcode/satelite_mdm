using Mdm.Domain.Geography.Names;
using Mdm.Domain.Locations;

namespace Mdm.Domain.Geography.Places;

/// <summary>Códigos de error de registrar y cambiar un lugar a mano (API-MDM-003 §7). Los que comparte con una sucesión son los de ella.</summary>
public static class PlaceErrors
{
    public const string AlreadyActive = "geo.place.already_active";
    public const string AlreadyInactive = "geo.place.already_inactive";
    public const string CountryMismatch = "geo.code.country_mismatch";

    /// <summary>La frontera ya no se asigna a mano: UNECE la retiró.</summary>
    public const string FunctionDeprecated = "geo.trade_location.function_deprecated";

    public const string Cycle = "geo.place.cycle";
    public const string NameDuplicate = "geo.place.name_duplicate";
    public const string SchemeNotApplicable = "geo.scheme.not_applicable";
    public const string CodeCurrentExists = "geo.code.current_exists";

    /// <summary>Registrar una división pide la escalera del país. Sale con el mismo <c>code</c> que CO-05, pero como conflicto: el país sí existe.</summary>
    public const string LadderMissing = "geo.country.schema_not_declared.on_register";

    // De forma (400).
    public const string PlaceTypeInvalid = "validation.place_type_invalid";
    public const string CanonicalCodeRequired = "validation.canonical_code_required";
    public const string NewParentRequired = "validation.new_parent_id_required";
    public const string SchemeCodeRequired = "validation.scheme_code_required";
    public const string CodeValueRequired = "validation.code_value_required";
    public const string Alpha2Invalid = "validation.alpha2_invalid";
    public const string Alpha3Invalid = "validation.alpha3_invalid";
    public const string NumericInvalid = "validation.numeric_code_invalid";
    public const string EnglishNameInvalid = "validation.english_name_invalid";
    public const string OfficialNameInvalid = "validation.official_name_invalid";
    public const string PlainNameInvalid = "validation.name_without_diacritics_invalid";
    public const string ParentRequired = "validation.parent_id_required";
    public const string FunctionsInvalid = "validation.trade_functions_invalid";
    public const string StatusDateRequired = "validation.unece_status_date_required";
    public const string IataInvalid = "validation.iata_code_invalid";
    public const string PointInvalid = "validation.geo_reference_invalid";
}

/// <summary>Un código guardado. Una fecha nula es que la fuente no la dice o que sigue vigente.</summary>
public sealed record PlaceCodeEntry(Guid Id, string SchemeCode, string Value)
{
    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public required SourceCitation Source { get; init; }

    public bool IsOpen => ValidTo is null;
}

/// <summary>Lo que dice UNECE de un lugar de comercio, o lo que una persona dice por ella. El estado es nulo si UNECE lo publica sin él.</summary>
public sealed record TradeData(IReadOnlyList<TradeFunction> Functions, UneceStatus? Status)
{
    public DateOnly? StatusDate { get; init; }

    public string? IataCode { get; init; }

    internal bool IsSameAs(TradeData other) =>
        (Status, StatusDate, IataCode) == (other.Status, other.StatusDate, other.IataCode) && Functions.ToHashSet().SetEquals(other.Functions);
}

/// <summary>El punto de referencia de un lugar, con su fuente.</summary>
public sealed record PlacePoint(decimal Latitude, decimal Longitude, GeoPrecision Precision, SourceCitation Source)
{
    /// <summary>Lo que guarda la columna: unos diez centímetros.</summary>
    public const int Decimals = 6;
}

/// <summary>Un puerto que se registra a mano, con su código ya normalizado.</summary>
public sealed record NewPort(string UnLocode, string OfficialName, TradeData Trade)
{
    /// <summary>El nombre sin tildes que publica UNECE, si se sabe.</summary>
    public string? PlainName { get; init; }

    public PlacePoint? Point { get; init; }

    public required SourceCitation Source { get; init; }
}

/// <summary>Lo que hay que saber del lugar del que cuelga otro.</summary>
public sealed record PlaceParent(Guid Id, PlaceType Type, PlaceStatus Status, string Path)
{
    public required Guid CountryId { get; init; }

    /// <summary>0 en el país; nulo en una localidad o un puerto.</summary>
    public int? Level { get; init; }

    /// <summary>Una sucesión sin terminar acaba con él: lo que se cuelgue ahora le impediría aplicarse.</summary>
    public bool IsEnding { get; init; }

    /// <summary>La ruta empieza por el país.</summary>
    public string CountryCode => Path.Split('/')[0];
}

/// <summary>De qué depende poder desactivar un lugar. Las ubicaciones y las sedes no cuentan: lo conservan.</summary>
public sealed record PlaceUse(bool HasActiveChildren, bool IsInOpenSuccession);

/// <summary>Un lugar guardado. Sus nombres los cambia <see cref="PlaceNames"/>: aquí solo llegan los de uno nuevo.</summary>
public sealed record GeoPlaceState(Guid Id, PlaceType Type, PlaceStatus Status, long Version)
{
    public required Guid CountryId { get; init; }

    public Guid? ParentId { get; init; }

    public int? Level { get; init; }

    public required string PathSegment { get; init; }

    public required string Path { get; init; }

    public required string OfficialName { get; init; }

    /// <summary>Solo al registrar un país: su lista lo muestra aunque sea igual al oficial.</summary>
    public string? EnglishName { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public IReadOnlyList<PlaceNameEntry> Names { get; init; } = [];

    public IReadOnlyList<PlaceCodeEntry> Codes { get; init; } = [];

    /// <summary>Solo en un puerto u otro lugar de comercio.</summary>
    public TradeData? Trade { get; init; }

    public PlacePoint? Point { get; init; }
}

/// <summary>El lugar, inmutable: cada cambio produce una copia.</summary>
public sealed record GeoPlaceProps(GeoPlaceState State) : IProps
{
    object ICloneable.Clone() => this with { };
}

namespace Mdm.Domain.Locations;

/// <summary>
/// Punto en WGS 84, con su detalle, su origen y cuándo se tomó. No es una dirección ni un territorio: dice dónde está el sitio.
/// </summary>
public sealed record GeoPoint(decimal Latitude, decimal Longitude)
{
    /// <summary>Siete decimales son un centímetro: más no aporta.</summary>
    public const int Decimals = 7;
    public const decimal MaxLatitude = 90;
    public const decimal MaxLongitude = 180;
    public const decimal MinElevation = -500;
    public const decimal MaxElevation = 9000;

    public decimal? ElevationMeters { get; init; }

    public required GeoPrecision Precision { get; init; }

    public required GeoPointSource Source { get; init; }

    /// <summary>Quién lo propuso y con qué licencia: el código de su fuente. Solo en uno geocodificado, y ahí siempre.</summary>
    public string? SourceCode { get; init; }

    public required DateTimeOffset CapturedAt { get; init; }
}

/// <summary>Las líneas de la dirección. El país y el lugar son los de la ubicación: no se repiten aquí.</summary>
public sealed record AddressLines(string Line1)
{
    public string? Line2 { get; init; }

    public string? LocalityText { get; init; }

    public string? AdministrativeAreaText { get; init; }

    public string? PostalCode { get; init; }

    public string? Reference { get; init; }
}

/// <summary>Esquemas de identificador de una ubicación (ADR-MDM-003 D6).</summary>
public static class LocationSchemes
{
    /// <summary>Global Location Number de GS1.</summary>
    public const string Gln = "GLN";

    /// <summary>Código que le da un sistema externo: siempre dice cuál.</summary>
    public const string Erp = "ERP";

    /// <summary>Código propio de la empresa, distinto del de MDM.</summary>
    public const string Internal = "INTERNAL";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { Gln, Erp, Internal };

    /// <summary>Trece dígitos; el último verifica: suma con pesos 1 y 3 alternados, módulo 10.</summary>
    public static bool IsGln(string value)
    {
        ArgumentNullException.ThrowIfNull(value);
        return value.Length == 13 && value.All(char.IsAsciiDigit)
            && value.Select((c, i) => (c - '0') * (i % 2 == 0 ? 1 : 3)).Sum() % 10 == 0;
    }
}

/// <summary>Esquema, valor y, si lo hay, sistema de origen: lo que no se repite entre los vigentes del tenant.</summary>
public sealed record LocationIdentifierKey(string Scheme, string Value, Guid? ExternalSystemId);

/// <summary>Un código de la ubicación, con su vigencia. Puede tener varios; ninguno es su identidad.</summary>
public sealed record LocationIdentifier(Guid Id, LocationIdentifierKey Key, Validity Validity);

/// <summary>Datos editables de una ubicación.</summary>
public sealed record LocationData(string Name, string TypeCode, string CountryCode)
{
    public Guid? GeoPlaceId { get; init; }

    public AddressLines? Lines { get; init; }

    public GeoPoint? Point { get; init; }

    public Guid? ParentLocationId { get; init; }

    public Validity Validity { get; init; }

    /// <summary>La dirección completa, con el país y el lugar de la ubicación; nula si no tiene.</summary>
    public PostalAddress? Address => Lines is null ? null : new PostalAddress(Lines.Line1, CountryCode)
    {
        GeoPlaceId = GeoPlaceId,
        Line2 = Lines.Line2,
        LocalityText = Lines.LocalityText,
        AdministrativeAreaText = Lines.AdministrativeAreaText,
        PostalCode = Lines.PostalCode,
        Reference = Lines.Reference,
    };

    /// <summary>Hace falta al menos uno de los tres: territorio, dirección o punto.</summary>
    internal bool HasPosition => GeoPlaceId is not null || Lines is not null || Point is not null;
}

/// <summary>Lo que solo la base sabe en el momento de escribir.</summary>
public sealed record LocationFacts
{
    public bool CodeTaken { get; init; }

    /// <summary>Otro identificador igual del tenant coincide en alguna fecha.</summary>
    public bool IdentifierTaken { get; init; }

    /// <summary>La ubicación que la contiene y, tras ella, todas las que contienen a esa; vacío si no existe o no se pidió.</summary>
    public IReadOnlyList<Guid> ParentChain { get; init; } = [];

    /// <summary>Lo que Geografía dice del país y del lugar.</summary>
    public AddressFacts Address { get; init; } = new();
}

/// <summary>Tipos y países activos, de la plataforma.</summary>
public sealed record LocationCatalogs(IReadOnlySet<string> Types, IReadOnlySet<string> Countries)
{
    /// <summary>Fuentes cuya licencia permite conservar el punto sin plazo (ADR-MDM-003 D10).</summary>
    public IReadOnlySet<string> StorableSources { get; init; } = new HashSet<string>();
}

/// <summary>Quién escribe, en qué día civil y con qué catálogos y hechos.</summary>
public sealed record LocationOperation(ActorId Actor, DateOnly Today, LocationCatalogs Catalogs, LocationFacts Facts);

/// <summary>Foto persistida de una ubicación con sus identificadores.</summary>
public sealed record LocationSnapshot(Guid Id, string Code, LocationData Data, LocationStatus Status)
{
    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }

    public IReadOnlyList<LocationIdentifier> Identifiers { get; init; } = [];
}

/// <summary>Estado de la ubicación. El código no cambia nunca.</summary>
public sealed class LocationProps : IProps
{
    internal LocationProps(Code code, AuditValueObject audit) => (Code, Audit) = (code, audit);

    public Code Code { get; }

    public AuditValueObject Audit { get; }

    public required LocationData Data { get; init; }

    public required LocationStatus Status { get; init; }

    internal LocationProps With(LocationData data) => new(Code, Audit) { Data = data, Status = Status };

    internal LocationProps With(LocationStatus status) => new(Code, Audit) { Data = Data, Status = status };

    public object Clone() => MemberwiseClone();
}

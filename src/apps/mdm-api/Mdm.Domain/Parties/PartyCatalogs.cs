using System.Text.RegularExpressions;

namespace Mdm.Domain.Parties;

using Mdm.Domain.Locations;

/// <summary>Esquema de identificador del catálogo (C-01).</summary>
public sealed record IdentifierScheme(string Code, string CountryCode)
{
    public const string PeruvianRuc = "PE-RUC";

    private static readonly int[] RucWeights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

    public string? Pattern { get; init; }

    public int MinLength { get; init; }

    public int MaxLength { get; init; }

    public bool IsFiscal { get; init; }

    public bool IsActive { get; init; }

    public IReadOnlySet<PartyType> AllowedTypes { get; init; } = new HashSet<PartyType>();

    /// <summary><c>INV-PTY-04</c>: longitud, patrón y, en el RUC, dígito verificador. Devuelve el error o nulo.</summary>
    internal string? Check(string value)
    {
        if (value.Length < MinLength || value.Length > MaxLength
            || (Pattern is not null && !Regex.IsMatch(value, Pattern, RegexOptions.NonBacktracking | RegexOptions.CultureInvariant)))
        {
            return PartyErrors.IdentifierFormat;
        }

        return Code == PeruvianRuc && !IsRuc(value) ? PartyErrors.IdentifierCheckDigit : null;
    }

    /// <summary>Módulo 11 sobre los diez primeros dígitos.</summary>
    private static bool IsRuc(string value)
    {
        var sum = RucWeights.Select((weight, i) => weight * (value[i] - '0')).Sum();
        return (11 - (sum % 11)) % 10 == value[10] - '0';
    }
}

/// <summary>Tipo de rol del catálogo (C-02).</summary>
public sealed record RoleType(string Code)
{
    public const string InternalCompany = "INTERNAL_COMPANY";

    public bool RequiresFiscalIdentifier { get; init; }

    /// <summary>Con un rol de este tipo, la Party puede tener unidades de negocio (<c>INV-PTY-27</c>).</summary>
    public bool AllowsBusinessUnits { get; init; }

    public bool IsActive { get; init; }

    public IReadOnlySet<PartyType> AllowedTypes { get; init; } = new HashSet<PartyType>();
}

/// <summary>Tipo de sede del catálogo; uno sin soporte no se elige, pero se conserva donde ya está.</summary>
public sealed record EstablishmentKind(string Code, bool IsSupported);

/// <summary>Los catálogos de la plataforma que necesitan las reglas de Party, leídos una vez por escritura.</summary>
public sealed record PartyCatalogs(
    IReadOnlyDictionary<string, IdentifierScheme> Schemes,
    IReadOnlyDictionary<string, RoleType> RoleTypes)
{
    /// <summary>Valores activos por esquema de clasificación activo.</summary>
    public IReadOnlyDictionary<string, IReadOnlySet<string>> Classifications { get; init; } = new Dictionary<string, IReadOnlySet<string>>();

    /// <summary>Tipos de sede activos.</summary>
    public IReadOnlyDictionary<string, EstablishmentKind> Kinds { get; init; } = new Dictionary<string, EstablishmentKind>();

    /// <summary>Tipos de lugar de llenado activos.</summary>
    public IReadOnlySet<string> FillingSiteKinds { get; init; } = new HashSet<string>();

    /// <summary>Países activos del maestro (ISO 3166-1 alfa-2).</summary>
    public IReadOnlySet<string> Countries { get; init; } = new HashSet<string>();
}

/// <summary>Lo que solo la base sabe del resto del tenant en el momento de escribir.</summary>
public sealed record PartyFacts
{
    public bool CodeTaken { get; init; }

    public bool IdentifierTaken { get; init; }

    /// <summary>De las empresas que nombra la petición, las que hoy son empresa del grupo.</summary>
    public IReadOnlySet<Guid> InternalCompanies { get; init; } = new HashSet<Guid>();

    /// <summary>Lo que Geografía dice de la dirección que se escribe.</summary>
    public AddressFacts Address { get; init; } = new();

    /// <summary>La ubicación que se escribe; nula si no se pidió o no existe en el tenant.</summary>
    public SiteLocation? Location { get; init; }

    /// <summary>¿La unidad de negocio que se asigna está activa? Nulo si el catálogo no la tiene.</summary>
    public bool? BusinessUnitIsActive { get; init; }

    /// <summary>De los sistemas que nombra la petición, los que tiene el catálogo del tenant, por su código.</summary>
    public IReadOnlyDictionary<string, AssignableSystem> Systems { get; init; } = new Dictionary<string, AssignableSystem>();
}

/// <summary>Lo que una sede o un lugar de llenado necesita saber de una ubicación: si admite usos nuevos y si tiene dirección.</summary>
public sealed record SiteLocation(bool IsUsable, bool HasAddress);

/// <summary>Quién escribe, en qué día civil y con qué catálogos y hechos.</summary>
public sealed record PartyOperation(ActorId Actor, DateOnly Today, PartyCatalogs Catalogs, PartyFacts Facts)
{
    public DateTimeOffset Now { get; init; } = TimeProvider.System.GetUtcNow();
}

namespace Mdm.Domain.Services;

/// <summary>Un código tributario del catálogo de un país.</summary>
public sealed record TaxCode(string CountryCode, bool IsActive);

/// <summary>
/// Los catálogos de la plataforma que necesitan las reglas del servicio, leídos una vez por escritura: cada código, con si se ofrece. Un código
/// que no está no existe (422); uno desactivado existe, pero ya no se asigna (409).
/// </summary>
public sealed record ServiceCatalogs
{
    public IReadOnlyDictionary<string, bool> Categories { get; init; } = new Dictionary<string, bool>();

    public IReadOnlyDictionary<string, bool> Units { get; init; } = new Dictionary<string, bool>();

    public IReadOnlyDictionary<string, bool> Profiles { get; init; } = new Dictionary<string, bool>();

    /// <summary>Tipos de rol de un socio: el que se exige al proveedor es uno de ellos (<c>INV-SRV-06</c>).</summary>
    public IReadOnlyDictionary<string, bool> RoleTypes { get; init; } = new Dictionary<string, bool>();

    public IReadOnlyDictionary<string, TaxCode> Affectations { get; init; } = new Dictionary<string, TaxCode>();

    public IReadOnlyDictionary<string, TaxCode> Detractions { get; init; } = new Dictionary<string, TaxCode>();
}

/// <summary>Quién escribe, en qué día civil y con qué catálogos.</summary>
public sealed record ServiceOperation(ActorId Actor, DateOnly Today, ServiceCatalogs Catalogs)
{
    public required DateTimeOffset Now { get; init; }

    /// <summary>¿El portador puede aprobar? Tras la primera activación, cambiar el servicio es cosa de quien aprueba.</summary>
    public bool CanApprove { get; init; }

    /// <summary>La empresa y la unidad de la asociación que se añade, el día en que empieza.</summary>
    public CompanyUnitFacts CompanyUnit { get; init; } = CompanyUnitFacts.Unknown;

    /// <summary>¿Otro servicio del tenant, en cualquier estado, usa ya el código del alta?</summary>
    public bool CodeTaken { get; init; }
}

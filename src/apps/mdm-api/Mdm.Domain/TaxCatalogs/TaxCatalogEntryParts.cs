namespace Mdm.Domain.TaxCatalogs;

/// <summary>Cuál de los dos catálogos tributarios por país. El prefijo nombra sus errores y sus asientos de auditoría.</summary>
public sealed class TaxCatalogKind : DomainEnumeration
{
    public static readonly TaxCatalogKind TaxAffectationType = new(1, nameof(TaxAffectationType), "tax_affectation_type");
    public static readonly TaxCatalogKind DetractionCode = new(2, nameof(DetractionCode), "detraction_code");

    private TaxCatalogKind(int id, string name, string prefix) : base(id, name) => Errors = new TaxCatalogErrorSet(prefix);

    public TaxCatalogErrorSet Errors { get; }
}

/// <summary>Estado de un código. No se borra: se desactiva.</summary>
public sealed class TaxCatalogStatus : DomainEnumeration
{
    public static readonly TaxCatalogStatus Active = new(1, nameof(Active));
    public static readonly TaxCatalogStatus Inactive = new(2, nameof(Inactive));

    private TaxCatalogStatus(int id, string name) : base(id, name)
    {
    }

    public static TaxCatalogStatus Of(bool isActive) => isActive ? Active : Inactive;
}

/// <summary>Un tramo de la tasa de detracción: el porcentaje y los días que rige, los dos incluidos.</summary>
public readonly record struct DetractionRate(decimal RatePercent, Validity Validity);

/// <summary>Cuándo se activó por primera vez y quién lo hizo.</summary>
public sealed record FirstTaxActivation(DateTimeOffset At, string? By);

/// <summary>Quién contrastó el nombre y los tramos con la fuente oficial, y cuándo (G-807).</summary>
public sealed record TaxVerification(DateTimeOffset At, string By);

/// <summary>Quién escribe y cuándo.</summary>
public sealed record TaxCatalogOperation(ActorId Actor, DateTimeOffset Now);

/// <summary>Lo que identifica un código: su catálogo, su país y el propio código, que lleva el país como prefijo.</summary>
public sealed record TaxCatalogKey(TaxCatalogKind Kind, string CountryCode, string Code);

/// <summary>Lo que se pide al dar de alta un código, con el estado en el que nace.</summary>
public sealed record NewTaxCatalogEntry(TaxCatalogKind Kind, string CountryCode, TaxCatalogCode Code)
{
    public required OfficialTaxCode OfficialCode { get; init; }

    public required Name Name { get; init; }

    public required TaxCatalogStatus Status { get; init; }

    /// <summary>Solo en un código de detracción.</summary>
    public RateSchedule Rates { get; init; } = RateSchedule.Empty;
}

/// <summary>Un cambio. Sin estado, no cambia; sin tramos, tampoco (los tipos de afectación no los tienen).</summary>
public sealed record TaxCatalogChange(Name Name, TaxCatalogStatus? Status, RateSchedule? Rates)
{
    /// <summary>El código del cuerpo, si llega: tiene que ser el que ya tiene.</summary>
    public TaxCatalogCode? Code { get; init; }
}

/// <summary>Foto persistida de un código.</summary>
public sealed record TaxCatalogSnapshot(TaxCatalogKey Key, string OfficialCode, string Name)
{
    public required TaxCatalogStatus Status { get; init; }

    public required AuditProps Audit { get; init; }

    public required long Version { get; init; }

    public FirstTaxActivation? FirstActivation { get; init; }

    public TaxVerification? Verification { get; init; }

    public IReadOnlyList<DetractionRate> Rates { get; init; } = [];
}

/// <summary>Estado del código, inmutable: cada cambio produce una copia. Ni el país, ni el código ni el código oficial cambian nunca.</summary>
public sealed record TaxCatalogEntryProps : IProps
{
    public required TaxCatalogKey Key { get; init; }

    public required OfficialTaxCode OfficialCode { get; init; }

    public required Name Name { get; init; }

    public required TaxCatalogStatus Status { get; init; }

    public required RateSchedule Rates { get; init; }

    public required FirstTaxActivation? FirstActivation { get; init; }

    public required TaxVerification? Verification { get; init; }

    public required AuditValueObject Audit { get; init; }

    object ICloneable.Clone() => this with { };

    internal static TaxCatalogEntryProps From(TaxCatalogSnapshot snapshot) => new()
    {
        Key = snapshot.Key,
        OfficialCode = OfficialTaxCode.Create(snapshot.OfficialCode),
        Name = Name.Create(snapshot.Name),
        Status = snapshot.Status,
        Rates = RateSchedule.Create(snapshot.Rates),
        FirstActivation = snapshot.FirstActivation,
        Verification = snapshot.Verification,
        Audit = AuditValueObject.Load(snapshot.Audit),
    };
}

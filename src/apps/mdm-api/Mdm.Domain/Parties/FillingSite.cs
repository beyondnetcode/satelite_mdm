namespace Mdm.Domain.Parties;

/// <summary>Estado de un lugar de llenado; cerrarlo es definitivo (<c>INV-PTY-23</c>). Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class FillingSiteStatus : DomainEnumeration
{
    public static readonly FillingSiteStatus Active = new(1, nameof(Active));
    public static readonly FillingSiteStatus Inactive = new(2, nameof(Inactive));
    public static readonly FillingSiteStatus Closed = new(3, nameof(Closed));

    private FillingSiteStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Estado de una zona de llenado. No se cierra: la desactiva el cierre de su lugar.</summary>
public sealed class FillingZoneStatus : DomainEnumeration
{
    public static readonly FillingZoneStatus Active = new(1, nameof(Active));
    public static readonly FillingZoneStatus Inactive = new(2, nameof(Inactive));

    private FillingZoneStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Punto propio del lugar, en WGS 84, con el radio de su geocerca (<c>INV-PTY-24</c>). Los dos ejes van juntos; aquí llegan como se recibieron.</summary>
public sealed record FillingPoint(decimal? Latitude, decimal? Longitude, int? GeofenceRadiusMeters)
{
    public const int MinRadius = 10;
    public const int MaxRadius = 5000;
}

/// <summary>Lo editable de un lugar de llenado. No tiene dirección propia: hereda la de su sede.</summary>
public sealed record FillingSiteData(string KindCode, string Name, Validity Validity)
{
    public const int MaxAccessReference = 300;
    public const int MaxScheduleNotes = 500;
    public const int MaxObservations = 1000;

    /// <summary>Contenedores a la vez, en un lugar o en una zona.</summary>
    public const int MaxCapacity = 99;

    public FillingPoint? Point { get; init; }

    /// <summary>La ubicación registrada donde está (ADR-MDM-003).</summary>
    public Guid? LocationId { get; init; }

    public string? AccessReference { get; init; }

    public int? MaxSimultaneousContainers { get; init; }

    public bool AcceptsReefer { get; init; }

    public bool AcceptsDangerousGoods { get; init; }

    public string? ScheduleNotes { get; init; }

    public string? Observations { get; init; }
}

/// <summary>Lo editable de una zona.</summary>
public sealed record FillingZoneData(string Name)
{
    public int? MaxSimultaneousContainers { get; init; }

    public string? Observations { get; init; }
}

/// <summary>Parte de un lugar de llenado, como un andén.</summary>
public sealed record FillingZone(Guid Id, string Code, FillingZoneData Data, FillingZoneStatus Status);

/// <summary>Lugar donde se llenan contenedores, dentro de una sede. Su código no se repite en la Party, tampoco el de uno cerrado (<c>INV-PTY-21</c>).</summary>
public sealed record FillingSite(Guid Id, Guid EstablishmentId, string Code, FillingSiteData Data, FillingSiteStatus Status)
{
    public IReadOnlyList<FillingZone> Zones { get; init; } = [];

    public EstablishmentClosure? Closure { get; init; }

    public required PartAudit Audit { get; init; }

    public bool IsCurrent(DateOnly day) => Status == FillingSiteStatus.Active && Data.Validity.Includes(day);

    public FillingZone? FindZone(Guid id) => Zones.FirstOrDefault(z => z.Id == id);

    /// <summary>Lo deja cerrado, con sus zonas desactivadas (<c>INV-PTY-22</c>, <c>INV-PTY-23</c>).</summary>
    internal FillingSite Close(PartyOperation operation) => this with
    {
        Status = FillingSiteStatus.Closed,
        Closure = new EstablishmentClosure(operation.Now, operation.Actor.GetValue()),
        Zones = [.. Zones.Select(z => z with { Status = FillingZoneStatus.Inactive })],
        Audit = Audit.ChangedBy(operation),
    };
}

/// <summary>Lugar que llega en un alta.</summary>
public sealed record NewFillingSite(Guid EstablishmentId, Code Code, FillingSiteData Data)
{
    /// <summary>IMO admitidos que pide la escritura. MDM aún no tiene ese catálogo, así que ninguno existe (G-801).</summary>
    public IReadOnlyList<string> DangerousGoodsCodes { get; init; } = [];
}

/// <summary>Cambio de un lugar.</summary>
public sealed record FillingSiteChange(FillingSiteData Data)
{
    /// <summary>La petición no nombra la ubicación: se queda la que tenía.</summary>
    public bool KeepsLocation { get; init; }

    public IReadOnlyList<string> DangerousGoodsCodes { get; init; } = [];
}

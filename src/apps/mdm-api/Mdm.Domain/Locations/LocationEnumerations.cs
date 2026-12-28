namespace Mdm.Domain.Locations;

/// <summary>Estado de una ubicación, reversible. Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class LocationStatus : DomainEnumeration
{
    public static readonly LocationStatus Active = new(1, nameof(Active));
    public static readonly LocationStatus Inactive = new(2, nameof(Inactive));

    private LocationStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Con qué detalle sitúa el punto: los mismos nombres que la georreferencia de un lugar (API-MDM-003).</summary>
public sealed class GeoPrecision : DomainEnumeration
{
    public static readonly GeoPrecision Exact = new(1, nameof(Exact));
    public static readonly GeoPrecision Address = new(2, nameof(Address));
    public static readonly GeoPrecision Locality = new(3, nameof(Locality));
    public static readonly GeoPrecision Area = new(4, nameof(Area));

    private GeoPrecision(int id, string name) : base(id, name)
    {
    }
}

/// <summary>De dónde salió el punto.</summary>
public sealed class GeoPointSource : DomainEnumeration
{
    /// <summary>Lo escribió una persona.</summary>
    public static readonly GeoPointSource Manual = new(1, nameof(Manual));

    /// <summary>Lo midió un equipo en el sitio.</summary>
    public static readonly GeoPointSource Device = new(2, nameof(Device));

    /// <summary>Llegó con los datos de otro sistema.</summary>
    public static readonly GeoPointSource Imported = new(3, nameof(Imported));

    /// <summary>Lo propuso un geocodificador a partir de la dirección y una persona lo aceptó (ADR-MDM-004).</summary>
    public static readonly GeoPointSource Geocoded = new(4, nameof(Geocoded));

    private GeoPointSource(int id, string name) : base(id, name)
    {
    }
}

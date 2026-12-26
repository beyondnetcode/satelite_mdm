namespace Mdm.Domain.Geography.Imports;

/// <summary>Estado de un lote. Los identificadores se persisten y siguen el orden del contrato.</summary>
public sealed class ImportStatus : DomainEnumeration
{
    public static readonly ImportStatus Received = new(1, "Received");
    public static readonly ImportStatus Parsing = new(2, "Parsing");
    public static readonly ImportStatus ReadyForReview = new(3, "ReadyForReview");
    public static readonly ImportStatus Failed = new(4, "Failed");
    public static readonly ImportStatus Approved = new(5, "Approved");
    public static readonly ImportStatus Applying = new(6, "Applying");
    public static readonly ImportStatus Applied = new(7, "Applied");
    public static readonly ImportStatus AppliedWithErrors = new(8, "AppliedWithErrors");
    public static readonly ImportStatus Rejected = new(9, "Rejected");

    private ImportStatus(int id, string name) : base(id, name)
    {
    }

    /// <summary>¿Alguien ya lo aprobó o lo rechazó?</summary>
    public bool IsDecided => Id >= Approved.Id;
}

/// <summary>Formato del archivo de una fuente. Solo <see cref="UnlocodeCsv"/> tiene lector.</summary>
public sealed class ImportFormat : DomainEnumeration
{
    public static readonly ImportFormat UnlocodeCsv = new(1, "UNLOCODE_CSV");
    public static readonly ImportFormat Iso3166Csv = new(2, "ISO3166_CSV");
    public static readonly ImportFormat UbigeoIneiCsv = new(3, "UBIGEO_INEI_CSV");
    public static readonly ImportFormat UbigeoReniecCsv = new(4, "UBIGEO_RENIEC_CSV");
    public static readonly ImportFormat UbigeoSunatCsv = new(5, "UBIGEO_SUNAT_CSV");
    public static readonly ImportFormat PostalCsv = new(6, "POSTAL_CSV");

    private ImportFormat(int id, string name) : base(id, name)
    {
    }
}

public sealed class DiffKind : DomainEnumeration
{
    public static readonly DiffKind Added = new(1, "Added");
    public static readonly DiffKind Changed = new(2, "Changed");

    /// <summary>El lugar ya no figura en la publicación: se propone desactivarlo, nunca borrarlo.</summary>
    public static readonly DiffKind Removed = new(3, "Removed");
    public static readonly DiffKind SuccessionProposed = new(4, "SuccessionProposed");

    /// <summary>Una línea que no se puede cargar; no detiene a las demás.</summary>
    public static readonly DiffKind Error = new(5, "Error");

    private DiffKind(int id, string name) : base(id, name)
    {
    }
}

public sealed class DiffDecision : DomainEnumeration
{
    public static readonly DiffDecision Accept = new(1, "Accept");
    public static readonly DiffDecision Exclude = new(2, "Exclude");

    private DiffDecision(int id, string name) : base(id, name)
    {
    }
}

public sealed class DiffApplyStatus : DomainEnumeration
{
    public static readonly DiffApplyStatus Pending = new(1, "Pending");
    public static readonly DiffApplyStatus Applied = new(2, "Applied");
    public static readonly DiffApplyStatus Failed = new(3, "Failed");
    public static readonly DiffApplyStatus Skipped = new(4, "Skipped");

    private DiffApplyStatus(int id, string name) : base(id, name)
    {
    }
}

namespace Mdm.Domain.Parties;

/// <summary>Vigencia en fechas civiles, cerrada por los dos lados; sin «hasta» es indefinida.</summary>
public readonly record struct Validity(DateOnly From, DateOnly? To)
{
    public bool Includes(DateOnly day) => From <= day && (To is null || day <= To);

    public bool Overlaps(Validity other) => (other.To is null || From <= other.To) && (To is null || other.From <= To);
}

/// <summary>Identificador oficial de la Party. Es único en su tenant para siempre (<c>INV-PTY-02</c>).</summary>
public sealed record PartyIdentifier(Guid Id, IdentifierKey Key, bool IsPrimary, Validity Validity);

/// <summary>País, esquema y valor ya normalizado: lo que identifica.</summary>
public sealed record IdentifierKey(string CountryCode, string SchemeCode, string Value);

/// <summary>Papel de la Party. Sin empresa vale para todo el tenant; con ella, solo ante esa empresa del grupo (D-074).</summary>
public sealed record PartyRole(Guid Id, string RoleTypeCode, PartyRoleStatus Status, Validity Validity, Guid? CompanyPartyId)
{
    public bool IsCurrent(DateOnly day) => Status == PartyRoleStatus.Active && Validity.Includes(day);

    /// <summary><c>INV-PTY-05</c>: chocan los de la misma empresa y uno de todo el tenant con cualquier otro.</summary>
    internal bool Clashes(NewRole other) =>
        Status != PartyRoleStatus.Terminated
        && string.Equals(RoleTypeCode, other.RoleTypeCode, StringComparison.Ordinal)
        && (CompanyPartyId is null || other.CompanyPartyId is null || CompanyPartyId == other.CompanyPartyId)
        && Validity.Overlaps(other.Validity);
}

/// <summary>Lo que la Party es (forma jurídica, sector…), con vigencia. Una vigente por esquema (<c>INV-PTY-35</c>).</summary>
public sealed record PartyClassification(Guid Id, string SchemeCode, string Value, Validity Validity);

/// <summary>Uso de la dirección de una sede; <c>IsDefault</c>, la que se propone para ese uso.</summary>
public sealed record EstablishmentPurpose(AddressPurpose Purpose, bool IsDefault);

/// <summary>Dirección postal en texto. Sin lugar de Geografía mientras MDM no guarde la escalera territorial.</summary>
public sealed record PostalAddress(string Line1, string CountryCode)
{
    public string? Line2 { get; init; }

    public string? Ubigeo { get; init; }

    public string? Department { get; init; }

    public string? Province { get; init; }

    public string? District { get; init; }

    public string? PostalCode { get; init; }

    public string? Reference { get; init; }
}

/// <summary>Datos editables de una sede.</summary>
public sealed record EstablishmentData(string KindCode, string Name, PostalAddress Address)
{
    public string? TaxEstablishmentCode { get; init; }

    public bool IsPrincipal { get; init; }

    /// <summary>Nulo en una edición: los propósitos no cambian.</summary>
    public IReadOnlyList<EstablishmentPurpose>? Purposes { get; init; }
}

/// <summary>Cierre definitivo de una sede.</summary>
public sealed record EstablishmentClosure(DateTimeOffset At, string By);

/// <summary>Sede de la Party. Activa y cerrada son ejes distintos: cerrar es terminal (<c>INV-PTY-10</c>).</summary>
public sealed record Establishment(Guid Id, string Code, EstablishmentData Data, bool IsActive)
{
    public EstablishmentClosure? Closure { get; init; }

    public bool IsClosed => Closure is not null;

    public IReadOnlyList<EstablishmentPurpose> Purposes => Data.Purposes ?? [];
}

/// <summary>Identificador que llega en un alta.</summary>
public sealed record NewIdentifier(IdentifierKey Key, DateOnly ValidFrom)
{
    public bool IsPrimary { get; init; }

    public bool ReplacesPrimary { get; init; }
}

/// <summary>Rol que llega en un alta.</summary>
public sealed record NewRole(string RoleTypeCode, Validity Validity, Guid? CompanyPartyId);

/// <summary>Clasificación que llega en un alta.</summary>
public sealed record NewClassification(string SchemeCode, string Value, DateOnly ValidFrom, bool ReplacesCurrent);

/// <summary>Razón social y nombre comercial, ya recortados.</summary>
public sealed record PartyNames(string LegalName, string? TradeName)
{
    public const int MaxLength = 200;
}

/// <summary>Datos de alta de una Party.</summary>
public sealed record NewParty(PartyType Type, Code Code, PartyNames Names, NewIdentifier Identifier, IReadOnlyList<NewRole> Roles);

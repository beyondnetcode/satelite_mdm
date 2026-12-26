namespace Mdm.Application.Parties;

using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Identificador recibido. Sin <c>ValidFrom</c> vale desde hoy.</summary>
public sealed record IdentifierInput(string? CountryCode, string? SchemeCode, string? Value, DateOnly? ValidFrom = null)
{
    /// <summary>País, esquema y valor normalizados: el valor va en mayúsculas y sin espacios ni guiones.</summary>
    internal IdentifierKey ToKey() => new(Text(CountryCode), Text(SchemeCode), Normalize(Value));

    internal static string Normalize(string? value) =>
        string.Concat((value ?? string.Empty).Where(c => !char.IsWhiteSpace(c) && c != '-')).ToUpperInvariant();

    private static string Text(string? value) => (value ?? string.Empty).Trim();
}

/// <summary>Rol recibido; con <c>CompanyPartyId</c> vale solo ante esa empresa del grupo.</summary>
public sealed record RoleInput(string? RoleTypeCode, DateOnly? ValidFrom = null, DateOnly? ValidTo = null, Guid? CompanyPartyId = null)
{
    internal NewRole ToRole(DateOnly today) =>
        new((RoleTypeCode ?? string.Empty).Trim(), new Validity(ValidFrom ?? today, ValidTo), CompanyPartyId);
}

/// <summary>Propósito recibido.</summary>
public sealed record PurposeInput(string? PurposeCode, bool IsDefault);

/// <summary>
/// Dirección recibida. <c>Ubigeo</c>, <c>Department</c>, <c>Province</c> y <c>District</c> son de lectura y siguen aquí por los clientes
/// anteriores: con lugar solo se comprueba que no lo contradigan; sin él, el departamento y el distrito valen como los textos neutrales.
/// </summary>
public sealed record AddressInput(string? Line1, string? CountryCode)
{
    public Guid? GeoPlaceId { get; init; }

    public string? Line2 { get; init; }

    public string? LocalityText { get; init; }

    public string? AdministrativeAreaText { get; init; }

    public string? Ubigeo { get; init; }

    public string? Department { get; init; }

    public string? Province { get; init; }

    public string? District { get; init; }

    public string? PostalCode { get; init; }

    public string? Reference { get; init; }

    internal PostalAddress ToAddress() => new((Line1 ?? string.Empty).Trim(), CountryCode ?? string.Empty)
    {
        Line2 = DomainGuards.NormalizeOptionalText(Line2),
        GeoPlaceId = GeoPlaceId,
        LocalityText = GeoPlaceId is null ? DomainGuards.NormalizeOptionalText(LocalityText) ?? DomainGuards.NormalizeOptionalText(District) : null,
        AdministrativeAreaText = GeoPlaceId is null
            ? DomainGuards.NormalizeOptionalText(AdministrativeAreaText) ?? DomainGuards.NormalizeOptionalText(Department)
            : null,
        PostalCode = DomainGuards.NormalizeOptionalText(PostalCode),
        Reference = DomainGuards.NormalizeOptionalText(Reference),
    };
}

/// <summary>Datos de una sede recibidos: su ubicación (<c>LocationId</c>) o una dirección propia, una de las dos. Sin <c>Purposes</c>: ninguno en el alta, los que tenía en el cambio.</summary>
public sealed record EstablishmentInput(string? KindCode, string? Name, AddressInput? Address)
{
    public Guid? LocationId { get; init; }

    public string? TaxEstablishmentCode { get; init; }

    public bool IsPrincipal { get; init; }

    public IReadOnlyList<PurposeInput>? Purposes { get; init; }

    internal EstablishmentData ToData() => new((KindCode ?? string.Empty).Trim(), (Name ?? string.Empty).Trim(), Address?.ToAddress())
    {
        LocationId = LocationId,
        TaxEstablishmentCode = DomainGuards.NormalizeOptionalText(TaxEstablishmentCode),
        IsPrincipal = IsPrincipal,
        Purposes = Purposes?.Select(p => new EstablishmentPurpose(PartyCodes.PurposeOf(p.PurposeCode)!, p.IsDefault)).OrderBy(p => p.Purpose.Id).ToList(),
    };
}

/// <summary>Nombres públicos (exactos, como en el contrato) de las enumeraciones de Party.</summary>
internal static class PartyCodes
{
    private static readonly Dictionary<string, AddressPurpose> Purposes =
        new[] { AddressPurpose.FISCAL, AddressPurpose.BILLING, AddressPurpose.DELIVERY, AddressPurpose.PICKUP }.ToDictionary(p => p.Name);

    private static readonly Dictionary<string, PartyType> Types = new[] { PartyType.ORGANIZATION, PartyType.PERSON }.ToDictionary(t => t.Name);

    private static readonly Dictionary<string, PartyStatus> Statuses =
        new[] { PartyStatus.Active, PartyStatus.Suspended, PartyStatus.Archived, PartyStatus.Merged }.ToDictionary(s => s.Name);

    public static AddressPurpose? PurposeOf(string? code) => Purposes.GetValueOrDefault(code ?? string.Empty);

    public static PartyType? TypeOf(string? name) => Types.GetValueOrDefault(name ?? string.Empty);

    public static PartyStatus? StatusOf(string? name) => Statuses.GetValueOrDefault(name ?? string.Empty);
}

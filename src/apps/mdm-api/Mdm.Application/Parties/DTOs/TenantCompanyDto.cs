namespace Mdm.Application.Parties.DTOs;

/// <summary>
/// La empresa del tenant (P-32, D-080). Sin vínculo solo llega <c>TenantId</c>. Todo lo que no es el vínculo se lee del socio en el
/// momento: aquí no se copia nada.
/// </summary>
public sealed record TenantCompanyDto(Guid TenantId)
{
    public Guid? PartyId { get; init; }

    public string? Code { get; init; }

    public string? LegalName { get; init; }

    public string? TradeName { get; init; }

    /// <summary>Su identificador fiscal vigente (el RUC en el Perú); nulo si no tiene.</summary>
    public TaxIdDto? TaxId { get; init; }

    /// <summary>¿Sigue activo y con el rol de empresa del grupo vigente? Si no, hay que elegir otra o reactivarlo.</summary>
    public bool IsCurrentCompany { get; init; }

    public long? Version { get; init; }

    public DateTimeOffset? CreatedAt { get; init; }

    public string? CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

public sealed record TaxIdDto(string CountryCode, string SchemeCode, string Value);

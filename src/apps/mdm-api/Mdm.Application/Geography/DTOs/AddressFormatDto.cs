namespace Mdm.Application.Geography.DTOs;

using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Geography;

/// <summary>Formato de dirección de un país (CO-08). <c>IsGeneric</c>: el país no declaró el suyo.</summary>
public sealed record AddressFormatDto(string CountryCode, AddressFormat Format, bool IsGeneric, long Version, AuditDto Audit)
{
    /// <summary>La versión 0 no la tiene ninguna fila: al declarar un formato, el ETag cambia.</summary>
    public static AddressFormatDto GenericFor(string countryCode) =>
        new(countryCode, AddressFormat.Generic, IsGeneric: true, 0, new AuditDto(null, null, null, null));
}

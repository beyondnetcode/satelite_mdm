namespace Mdm.Application.Parties.Abstractions;

using Mdm.Application.Parties.DTOs;

/// <summary>Lectura de la empresa del tenant de la petición, con los datos de su socio ese día.</summary>
public interface ITenantCompanyReadStore
{
    Task<TenantCompanyDto> GetAsync(DateOnly day, CancellationToken ct);
}

namespace Mdm.Application.Common;

/// <summary>Puerto de la zona horaria que el tenant de la petición eligió en la suite (D-080).</summary>
public interface ITenantTimeZoneReader
{
    /// <summary>Zona IANA, o <c>null</c> si la petición no trae tenant o si aún no eligió región.</summary>
    Task<string?> GetAsync(CancellationToken ct);
}

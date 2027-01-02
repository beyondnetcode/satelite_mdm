namespace Mdm.Application.TenantErasures;

/// <summary>Cómo van los borrados de datos de un tenant que SSM pidió (D-127).</summary>
/// <param name="Pending">Cuántos tenants están cerrados mientras se borra.</param>
/// <param name="StalledSeconds">Cuánto lleva sin avanzar el que más; nulo si ninguno pasa de lo admitido.</param>
public sealed record TenantErasureHealth(int Pending, long? StalledSeconds);

/// <summary>Los borrados pendientes: mientras un tenant tiene uno, MDM no lo atiende.</summary>
public interface ITenantErasures
{
    Task<bool> IsPendingAsync(Guid tenantId, CancellationToken ct);

    Task<TenantErasureHealth> CheckAsync(CancellationToken ct);
}

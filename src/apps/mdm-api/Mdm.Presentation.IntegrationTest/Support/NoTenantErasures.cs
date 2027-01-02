using Mdm.Application.TenantErasures;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Sin base de datos no hay borrados pendientes.</summary>
public sealed class NoTenantErasures : ITenantErasures
{
    public Task<bool> IsPendingAsync(Guid tenantId, CancellationToken ct) => Task.FromResult(false);

    public Task<TenantErasureHealth> CheckAsync(CancellationToken ct) => Task.FromResult(new TenantErasureHealth(0, null));
}

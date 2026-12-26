using Doukast.Tenancy.Projection;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>
/// Proyección del tenant falsa para las pruebas sin SQL Server: todo tenant opera, salvo los que la prueba marque.
/// Con base real (E2E) se usa la proyección de verdad, sembrada por <see cref="MdmApiFixture"/>.
/// </summary>
public sealed class OperativeTenantDirectory : ITenantDirectory
{
    public Task<TenantProjection?> FindAsync(Guid ssmTenantParentId, CancellationToken cancellationToken = default) =>
        Task.FromResult<TenantProjection?>(TenantProjection.FromState(
            new TenantStateMessage(ssmTenantParentId, 1, "T" + ssmTenantParentId.ToString("N")[..12], "Tenant", TypeOf(ssmTenantParentId), TenantStatuses.Active, ["MDM"]),
            "MDM",
            DateTimeOffset.UnixEpoch));

    /// <summary>El tenant interno de las pruebas es <c>INTERNAL</c>; los demás son clientes.</summary>
    public static string TypeOf(Guid tenant) => tenant == TestJwtIssuer.InternalTenant ? "INTERNAL" : "EXTERNAL";
}

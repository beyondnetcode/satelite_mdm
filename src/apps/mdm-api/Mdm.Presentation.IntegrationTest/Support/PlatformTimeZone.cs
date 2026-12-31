using Mdm.Application.Common;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>El tenant de estas pruebas no eligió zona horaria.</summary>
internal sealed class PlatformTimeZone : ITenantTimeZoneReader
{
    public Task<string?> GetAsync(CancellationToken ct) => Task.FromResult<string?>(null);
}

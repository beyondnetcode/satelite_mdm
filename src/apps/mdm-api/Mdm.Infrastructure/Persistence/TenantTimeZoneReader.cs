using Doukast.Tenancy.Projection;
using Mdm.Application.Common;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>La lee de la proyección de los tenants de SSM, siempre la del tenant del portador.</summary>
internal sealed class TenantTimeZoneReader(MdmDbContext dbContext) : ITenantTimeZoneReader
{
    public async Task<string?> GetAsync(CancellationToken ct)
    {
        var caller = dbContext.CurrentTenantId;
        return caller == Guid.Empty
            ? null
            : await dbContext.Set<TenantProjection>().AsNoTracking()
                .Where(t => t.SsmTenantParentId == caller && t.Region != null)
                .Select(t => t.Region!.TimeZone)
                .SingleOrDefaultAsync(ct)
                .ConfigureAwait(false);
    }
}

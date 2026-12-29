using Doukast.Tenancy.Projection;
using Mdm.Application.SuiteTenants;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lee la proyección de los tenants de SSM. Toda lectura parte de <see cref="VisibleAsync"/>.</summary>
internal sealed class SuiteTenantReadStore(MdmDbContext dbContext) : ISuiteTenantReadStore
{
    private const string InternalType = "INTERNAL";

    public async Task<SuiteTenantRows> ListAsync(SuiteTenantFilter filter, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        var query = await VisibleAsync(ct).ConfigureAwait(false);
        query = filter.Status is { } status ? query.Where(t => t.Status == status) : query.Where(t => t.Status != TenantStatuses.Deleted);
        if (!string.IsNullOrEmpty(filter.Search))
        {
            query = query.Where(t => t.Code.Contains(filter.Search) || t.Name.Contains(filter.Search));
        }

        if (filter.After is { } after)
        {
            query = query.Where(KeysetPaging.Beyond<TenantProjection, string>(t => t.Code, (after.Code, after.Id), descending: false));
        }

        var rows = await query.OrderBy(t => t.Code).ThenBy(t => t.Id).Take(filter.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(filter.Take).ToList();
        var last = rows.Count > filter.Take ? new SuiteTenantPosition(page[^1].Code, page[^1].Id) : null;
        return new SuiteTenantRows([.. page.Select(Publish)], last);
    }

    public async Task<SuiteTenantDto?> GetAsync(Guid tenantId, CancellationToken ct)
    {
        var visible = await VisibleAsync(ct).ConfigureAwait(false);
        var tenant = await visible.SingleOrDefaultAsync(t => t.SsmTenantParentId == tenantId, ct).ConfigureAwait(false);
        return tenant is null ? null : Publish(tenant);
    }

    /// <summary>Todos para el tenant interno; para los demás, y sin tenant, solo el propio: cierra por defecto.</summary>
    private async Task<IQueryable<TenantProjection>> VisibleAsync(CancellationToken ct)
    {
        var caller = dbContext.CurrentTenantId;
        var all = dbContext.Set<TenantProjection>().AsNoTracking();
        var isInternal = await all.AnyAsync(t => t.SsmTenantParentId == caller && t.Type == InternalType, ct).ConfigureAwait(false);
        return isInternal ? all : all.Where(t => t.SsmTenantParentId == caller);
    }

    private SuiteTenantDto Publish(TenantProjection tenant) => new(tenant.SsmTenantParentId, tenant.Code, tenant.Name)
    {
        Type = tenant.Type,
        Status = tenant.Status,
        HasMdm = tenant.IsEntitled,
        IsOwn = tenant.SsmTenantParentId == dbContext.CurrentTenantId,
        Region = tenant.Region is { } region ? new SuiteTenantRegionDto(region.CountryCode, region.CurrencyCode, region.TimeZone) : null,
        SyncedAt = tenant.SyncedAt,
    };
}

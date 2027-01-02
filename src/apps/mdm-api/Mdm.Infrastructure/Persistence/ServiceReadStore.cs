using System.Linq.Expressions;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Services.Abstractions;
using Mdm.Application.Services.DTOs;
using Mdm.Domain.Services;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lectura de los servicios y su historial, sin rastreo. El tenant lo aplica el filtro global del contexto.</summary>
internal sealed class ServiceReadStore(MdmDbContext dbContext) : IServiceReadStore
{
    /// <summary>Solo en el predicado de búsqueda: ignora mayúsculas y tildes sin perder la distinción al guardar.</summary>
    private const string SearchCollation = "Latin1_General_100_CI_AI";

    public async Task<ServiceDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct)
    {
        var row = await ServiceQueries.WithParts(dbContext.Services.AsNoTracking()).FirstOrDefaultAsync(s => s.Id == id, ct).ConfigureAwait(false);
        return row is null ? null : ServiceRecordMapper.ToDto(row, today, await ServiceQueries.DraftEditorsAsync(dbContext, row, ct).ConfigureAwait(false));
    }

    public async Task<ServiceRows> ListAsync(ServiceFilter filter, ServiceWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(window);
        var query = Filter(dbContext.Services.AsNoTracking(), filter);
        int? total = window.WithTotal ? await query.CountAsync(ct).ConfigureAwait(false) : null;

        var page = ServicePaging.Order(ServicePaging.After(query, filter, window.After), filter).Skip(window.Skip).Take(window.Take + 1);
        var rows = await (filter.IncludeTreatments ? ServiceQueries.WithParts(page) : page.Include(s => s.Usages)).ToListAsync(ct).ConfigureAwait(false);

        var items = rows.Take(window.Take).ToList();
        var last = rows.Count > window.Take ? ServicePaging.PositionOf(items[^1], filter.Sort) : null;
        return new ServiceRows([.. items.Select(s => ServiceRecordMapper.ToSummary(s, filter.Day, filter.IncludeTreatments))], last, total);
    }

    public async Task<IReadOnlyList<ServiceHistoryEntryDto>?> ListHistoryAsync(Guid id, (long Before, int Take) window, CancellationToken ct)
    {
        if (!await dbContext.Services.AsNoTracking().AnyAsync(s => s.Id == id, ct).ConfigureAwait(false))
        {
            return null;
        }

        var (before, take) = window;
        var rows = await dbContext.ServiceHistory.AsNoTracking()
            .Where(h => h.ServiceId == id && h.Version < before)
            .OrderByDescending(h => h.Version)
            .Take(take)
            .ToListAsync(ct)
            .ConfigureAwait(false);
        return [.. rows.Select(ServiceRecordMapper.ToEntry)];
    }

    private static IQueryable<ServiceRecord> Filter(IQueryable<ServiceRecord> query, ServiceFilter f)
    {
        Expression<Func<ServiceRecord, bool>>?[] conditions =
        [
            HasStatus(f.Status),
            f.Usage is null ? null : HasUsage((byte)f.Usage.Id),
            f.UsableOnly ? IsUsable(f.Day, (byte?)f.Usage?.Id) : null,
            .. HasData(f),
            f.UpdatedSince is { } since ? s => s.FirstActivatedAt != null && (s.UpdatedAt ?? s.CreatedAt) >= since : null,
            f.Search is null ? null : Matches(f.Search),
        ];
        return conditions.OfType<Expression<Func<ServiceRecord, bool>>>().Aggregate(query, (filtered, condition) => filtered.Where(condition));
    }

    private static IEnumerable<Expression<Func<ServiceRecord, bool>>?> HasData(ServiceFilter f) =>
    [
        f.ActivationPending is { } pending ? s => (s.ActivationPendingBy != null) == pending : null,
        f.CategoryCode is { } category ? s => s.CategoryCode == category : null,
        f.UnitOfMeasureCode is { } unit ? s => s.UnitOfMeasureCode == unit : null,
        f.IsIntegrated is { } integrated ? s => s.IsIntegratedLogisticsService == integrated : null,
    ];

    private static Expression<Func<ServiceRecord, bool>> HasStatus(ServiceStatus? status)
    {
        var id = (byte)(status ?? ServiceStatus.Discarded).Id;
        return status is null ? s => s.StatusId != id : s => s.StatusId == id;
    }

    private static Expression<Func<ServiceRecord, bool>> HasUsage(byte kind) => s => s.Usages.Any(u => u.KindId == kind);

    private static Expression<Func<ServiceRecord, bool>> IsUsable(DateOnly day, byte? kind)
    {
        var (active, open) = ((byte)ServiceStatus.Active.Id, (byte)UsageStatus.Open.Id);
        return s => s.StatusId == active && s.ValidFrom <= day && (s.ValidTo == null || s.ValidTo >= day)
            && s.Usages.Any(u => u.StatusId == open && (kind == null || u.KindId == kind));
    }

    private static Expression<Func<ServiceRecord, bool>> Matches(string text) => s =>
        EF.Functions.Collate(s.Code, SearchCollation).Contains(text) || EF.Functions.Collate(s.Name, SearchCollation).Contains(text);
}

/// <summary>Orden total de S-01 y continuación tras una posición (ADR-0261): el campo pedido y el <c>id</c>.</summary>
internal static class ServicePaging
{
    private static readonly Expression<Func<ServiceRecord, string>> ByCode = s => s.Code;
    private static readonly Expression<Func<ServiceRecord, string>> ByName = s => s.Name;
    private static readonly Expression<Func<ServiceRecord, DateTimeOffset>> ByCreatedAt = s => s.CreatedAt;
    private static readonly Expression<Func<ServiceRecord, DateTimeOffset>> ByUpdatedAt = s => s.UpdatedAt ?? s.CreatedAt;

    public static IQueryable<ServiceRecord> Order(IQueryable<ServiceRecord> query, ServiceFilter f) => f.Sort switch
    {
        ServiceSort.Name => Order(query, ByName, f.Descending),
        ServiceSort.CreatedAt => Order(query, ByCreatedAt, f.Descending),
        ServiceSort.UpdatedAt => Order(query, ByUpdatedAt, f.Descending),
        _ => Order(query, ByCode, f.Descending),
    };

    public static IQueryable<ServiceRecord> After(IQueryable<ServiceRecord> query, ServiceFilter f, ServicePosition? after) => (after, f.Sort) switch
    {
        (null, _) => query,
        (_, ServiceSort.Name) => query.Where(Beyond(ByName, after, f.Descending)),
        (_, ServiceSort.CreatedAt) => query.Where(Beyond(ByCreatedAt, after, f.Descending)),
        (_, ServiceSort.UpdatedAt) => query.Where(Beyond(ByUpdatedAt, after, f.Descending)),
        _ => query.Where(Beyond(ByCode, after, f.Descending)),
    };

    public static ServicePosition PositionOf(ServiceRecord row, ServiceSort sort) => new(
        sort switch
        {
            ServiceSort.Name => row.Name,
            ServiceSort.CreatedAt => PartySortKeys.Of(row.CreatedAt),
            ServiceSort.UpdatedAt => PartySortKeys.Of(row.UpdatedAt ?? row.CreatedAt),
            _ => row.Code,
        },
        row.Id);

    private static Expression<Func<ServiceRecord, bool>> Beyond<TKey>(Expression<Func<ServiceRecord, TKey>> key, ServicePosition after, bool descending) =>
        KeysetPaging.Beyond(key, (after.Key, after.Id), descending);

    private static IQueryable<ServiceRecord> Order<TKey>(IQueryable<ServiceRecord> query, Expression<Func<ServiceRecord, TKey>> key, bool descending) =>
        (descending ? query.OrderByDescending(key) : query.OrderBy(key)).ThenBy(s => s.Id);
}

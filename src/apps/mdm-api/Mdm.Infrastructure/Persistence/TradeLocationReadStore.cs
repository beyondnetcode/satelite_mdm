using System.Linq.Expressions;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Domain.Geography;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lectura de los lugares de comercio. Su UN/LOCODE es el último tramo de su ruta: buscar por él usa <c>IX_GeoPlaces_TradeLocations</c>.</summary>
internal sealed class TradeLocationReadStore(MdmDbContext dbContext) : ITradeLocationReadStore
{
    private static readonly byte Trade = (byte)PlaceType.TradeLocation.Id;
    private static readonly byte Active = (byte)PlaceStatus.Active.Id;
    private static readonly byte Historical = (byte)PlaceStatus.Historical.Id;
    private static readonly byte?[] UsableStatuses = [.. DomainEnumeration.GetAll<UneceStatus>().Where(s => s.IsUsable).Select(s => (byte?)s.Id)];
    private static readonly string[] UsableFunctions = [.. DomainEnumeration.GetAll<TradeFunction>().Where(f => f.CountsForDocuments).Select(f => f.Code.ToString())];

    public async Task<PlaceRows> SearchAsync(TradeLocationFilter filter, StoreSlice<PlacePosition> slice, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(slice);
        var query = Filter(filter);
        if (slice.After is { } after)
        {
            query = query.Where(KeysetPaging.Beyond<GeoPlaceRecord, string>(p => p.PathSegment, (after.Key, after.Id), descending: false));
        }

        query = query.OrderBy(p => p.PathSegment).ThenBy(p => p.Id).Take(slice.Take + 1).Include(p => p.Functions);
        var rows = await (filter.Name is null ? query : query.Include(p => p.Names)).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(slice.Take).ToList();
        var tree = await PlaceTree.LoadAsync(dbContext, page, filter.Day, ct).ConfigureAwait(false);
        var named = new PlaceFilter(filter.Day) { Name = filter.Name };
        var items = page.Select(p => new PlaceSummaryDto(tree.NodeOf(p), PlaceReadStore.MatchedNameOf(p, named)) { TradeLocation = PlaceMapper.ToTradeLocation(p) });
        return new PlaceRows([.. items], rows.Count > slice.Take ? new PlacePosition(page[^1].PathSegment, page[^1].Id) : null, null);
    }

    public Task<Guid?> FindByCodeAsync(string unLocode, CancellationToken ct) => dbContext.GeoPlaces.AsNoTracking()
        .Where(p => p.TypeId == Trade && p.PathSegment == unLocode)
        .Select(p => (Guid?)p.Id)
        .FirstOrDefaultAsync(ct);

    private IQueryable<GeoPlaceRecord> Filter(TradeLocationFilter f)
    {
        Expression<Func<GeoPlaceRecord, bool>>?[] conditions =
        [
            p => p.TypeId == Trade && p.StatusId != Historical,
            PlaceReadStore.ExistsOn(f.Day),
            f.CountryCode is { } country ? p => dbContext.Countries.Any(c => c.Id == p.CountryPlaceId && c.Alpha2 == country) : null,
            f.CodePrefix is { } prefix ? p => p.PathSegment.StartsWith(prefix) : null,
            f.Name is { } name ? PlaceReadStore.HasNameStarting(name, f.Day) : null,
            HasFunction([.. f.Functions.Select(x => x.Code.ToString())]),
            HasUneceStatus((byte?)f.UneceStatus?.Id),
            HasOrigin((byte?)f.Origin?.Id),
            IsUsable(f.IsUsable),
        ];
        return conditions.OfType<Expression<Func<GeoPlaceRecord, bool>>>()
            .Aggregate(dbContext.GeoPlaces.AsNoTracking(), (filtered, condition) => filtered.Where(condition));
    }

    private static Expression<Func<GeoPlaceRecord, bool>>? HasFunction(string[] functions) =>
        functions.Length == 0 ? null : p => p.Functions.Any(x => functions.Contains(x.FunctionCode));

    private static Expression<Func<GeoPlaceRecord, bool>>? HasUneceStatus(byte? status) => status is null ? null : p => p.UneceStatusId == status;

    private static Expression<Func<GeoPlaceRecord, bool>>? HasOrigin(byte? origin) => origin is null ? null : p => p.TradeOriginId == origin;

    /// <summary>La misma regla que <see cref="UnLocode.IsUsableInTradeDocuments"/>, en SQL.</summary>
    private static Expression<Func<GeoPlaceRecord, bool>>? IsUsable(bool? expected) => expected is not { } usable
        ? null
        : p => (p.StatusId == Active && UsableStatuses.Contains(p.UneceStatusId) && p.Functions.Any(x => UsableFunctions.Contains(x.FunctionCode))) == usable;
}

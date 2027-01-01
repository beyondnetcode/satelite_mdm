using System.Linq.Expressions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lectura transversal de los lugares de llenado (F-12 a F-14), sin rastreo. El tenant lo aplica el filtro global del contexto.</summary>
internal sealed class FillingSiteReadStore(MdmDbContext dbContext) : IFillingSiteReadStore
{
    public async Task<FillingSiteRows> SearchAsync(FillingSiteFilter filter, FillingSiteWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(window);
        var query = await FilterAsync(filter, ct).ConfigureAwait(false);
        if (window.After is var (code, id))
        {
            query = query.Where(KeysetPaging.Beyond<FillingSiteRecord, string>(s => s.Code, (code, id), descending: false));
        }

        // Una fila de más dice si hay otra página sin contar el total.
        var rows = await InOrder(query).Take(window.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(window.Take).ToList();
        var last = rows.Count > window.Take ? new FillingSitePosition(page[^1].Code, page[^1].Id) : null;
        return new FillingSiteRows([.. page.Select(s => ToDto(s, filter.Today))], last);
    }

    public async Task<IReadOnlyList<FillingSiteDto>> FindAsync(IReadOnlyCollection<Guid> ids, DateOnly today, CancellationToken ct)
    {
        var rows = await InOrder(Rows().Where(s => ids.Contains(s.Id))).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(s => ToDto(s, today))];
    }

    public Task<bool> PlaceExistsAsync(Guid placeId, CancellationToken ct) => dbContext.GeoPlaces.AsNoTracking().AnyAsync(p => p.Id == placeId, ct);

    private static FillingSiteDto ToDto(FillingSiteRecord row, DateOnly today) =>
        PartyDtoMapper.ToDto(FillingSiteRecordMapper.ToFillingSite(row), row.PartyId, today);

    private IQueryable<FillingSiteRecord> Rows() => dbContext.FillingSites.AsNoTracking().Include(s => s.Zones);

    private static IQueryable<FillingSiteRecord> InOrder(IQueryable<FillingSiteRecord> query) => query.OrderBy(s => s.Code).ThenBy(s => s.Id);

    private async Task<IQueryable<FillingSiteRecord>> FilterAsync(FillingSiteFilter f, CancellationToken ct)
    {
        var status = (byte?)f.Status?.Id;
        Expression<Func<FillingSiteRecord, bool>>?[] conditions =
        [
            f.PartyId is { } party ? s => s.PartyId == party : null,
            f.EstablishmentId is { } establishment ? s => s.EstablishmentId == establishment : null,
            HasCode(f),
            status is null ? null : s => s.StatusId == status,
            f.PlaceId is { } place ? await IsUnderAsync(place, ct).ConfigureAwait(false) : null,
        ];
        return conditions.OfType<Expression<Func<FillingSiteRecord, bool>>>().Aggregate(Rows(), (filtered, condition) => filtered.Where(condition));
    }

    private static Expression<Func<FillingSiteRecord, bool>>? HasCode(FillingSiteFilter f)
    {
        if (f.Code is not { } code)
        {
            return null;
        }

        return f.PartyId is null ? s => s.Code.StartsWith(code) : s => s.Code == code;
    }

    /// <summary>La sede está en ese lugar o en uno de sus descendientes: por su dirección propia o por la de su ubicación.</summary>
    private async Task<Expression<Func<FillingSiteRecord, bool>>> IsUnderAsync(Guid placeId, CancellationToken ct)
    {
        var path = await dbContext.GeoPlaces.AsNoTracking().Where(p => p.Id == placeId).Select(p => p.Path).SingleAsync(ct).ConfigureAwait(false);
        var below = path + "/";
        var places = dbContext.GeoPlaces.Where(p => p.Id == placeId || p.Path.StartsWith(below)).Select(p => (Guid?)p.Id);
        return s => dbContext.Establishments.Any(e => e.Id == s.EstablishmentId
            && (places.Contains(e.GeoPlaceId) || dbContext.Locations.Any(l => l.Id == e.LocationId && places.Contains(l.GeoPlaceId))));
    }
}

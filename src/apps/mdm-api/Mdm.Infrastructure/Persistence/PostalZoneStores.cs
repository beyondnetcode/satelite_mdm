using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.PostalZones;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de las zonas postales. Lee rastreado y confirma con la unidad de trabajo del alcance.</summary>
internal sealed class PostalZoneRepository(MdmDbContext dbContext) : IPostalZoneRepository
{
    public async Task<PostalZone?> GetAsync(Guid id, CancellationToken ct)
    {
        var row = await FindAsync(id, ct).ConfigureAwait(false);
        if (row is null)
        {
            return null;
        }

        var country = await dbContext.Countries.Where(c => c.Id == row.CountryPlaceId).Select(c => c.Alpha2).SingleAsync(ct).ConfigureAwait(false);
        return PostalZone.Load(new PostalZoneState(row.Id, country, row.Code, row.Version)
        {
            ValidFrom = row.ValidFrom,
            ValidTo = row.ValidTo,
            SourceCode = row.Source.Code,
            SourceVersion = row.SourceVersion,
            PlaceIds = [.. row.Places.Select(p => p.GeoPlaceId)],
        });
    }

    public Task<PostalPolicy?> GetPolicyAsync(string countryCode, CancellationToken ct) => dbContext.CountryTerritorialSchemas.AsNoTracking()
        .Where(s => dbContext.Countries.Any(c => c.Id == s.CountryId && c.Alpha2 == countryCode))
        .Select(s => new PostalPolicy(s.UsesPostalCode, s.PostalCodePattern)).FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyList<PostalPlace>> GetPlacesAsync(IReadOnlyList<Guid> ids, CancellationToken ct)
    {
        var known = ids.ToArray();
        var rows = await dbContext.GeoPlaces.AsNoTracking().Where(p => known.Contains(p.Id))
            .Select(p => new { p.Id, Country = dbContext.Countries.Where(c => c.Id == p.CountryPlaceId).Select(c => c.Alpha2).First(), p.StatusId }).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(r => new PostalPlace(r.Id, r.Country, DomainEnumeration.FromValue<PlaceStatus>(r.StatusId)!))];
    }

    public Task<bool> CodeExistsAsync(string countryCode, string code, CancellationToken ct) => dbContext.PostalZones.AsNoTracking()
        .AnyAsync(z => z.Code == code && z.ValidTo == null && dbContext.Countries.Any(c => c.Id == z.CountryPlaceId && c.Alpha2 == countryCode), ct);

    public async Task AddAsync(PostalZone zone, string actor, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(zone);
        var state = zone.State;
        dbContext.PostalZones.Add(new PostalZoneRecord
        {
            Id = state.Id,
            CountryPlaceId = await dbContext.Countries.Where(c => c.Alpha2 == state.CountryCode).Select(c => c.Id).SingleAsync(ct).ConfigureAwait(false),
            Code = state.Code,
            ValidFrom = state.ValidFrom,
            Source = await dbContext.SourceLicenses.SingleAsync(s => s.Code == state.SourceCode, ct).ConfigureAwait(false),
            SourceVersion = state.SourceVersion,
            Version = state.Version,
            CreatedBy = actor,
            CreatedAt = OutboxCapture.Now(),
            Places = [.. state.PlaceIds.Select(id => new PostalZonePlaceRecord { GeoPlaceId = id })],
        });
    }

    public async Task UpdateAsync(PostalZone zone, string actor, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(zone);
        var state = zone.State;
        var row = await FindAsync(state.Id, ct).ConfigureAwait(false) ?? throw new ConcurrencyConflictException("La zona postal ya no existe en el maestro.");
        var withdrawn = row.Places.Where(p => !state.PlaceIds.Contains(p.GeoPlaceId)).ToList();
        dbContext.RemoveRange(withdrawn);
        row.Places.RemoveAll(withdrawn.Contains);
        dbContext.AddRange(state.PlaceIds.Where(id => !row.Places.Exists(p => p.GeoPlaceId == id)).Select(id => new PostalZonePlaceRecord { PostalZoneId = row.Id, GeoPlaceId = id }));
        (row.ValidTo, row.Version, row.UpdatedBy, row.UpdatedAt) = (state.ValidTo, state.Version, actor, OutboxCapture.Now());
        dbContext.Entry(row).Property(z => z.Version).OriginalValue = zone.PersistedVersion;
    }

    private Task<PostalZoneRecord?> FindAsync(Guid id, CancellationToken ct) =>
        dbContext.PostalZones.Include(z => z.Places).Include(z => z.Source).FirstOrDefaultAsync(z => z.Id == id, ct);
}

/// <summary>Lectura de las zonas postales, sin rastreo.</summary>
internal sealed class PostalZoneReadStore(MdmDbContext dbContext) : IPostalZoneReadStore
{
    public async Task<StorePage<PostalZoneDto, PlacePosition>> ListAsync(PostalZoneFilter filter, StoreSlice<PlacePosition> slice, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(slice);
        var query = Filter(filter);
        if (slice.After is { } after)
        {
            query = query.Where(KeysetPaging.Beyond<PostalZoneRecord, string>(z => z.Code, (after.Key, after.Id), descending: false));
        }

        var rows = await query.OrderBy(z => z.Code).ThenBy(z => z.Id).Take(slice.Take + 1).Include(z => z.Source).Include(z => z.Places).AsSplitQuery().ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(slice.Take).ToList();
        var last = rows.Count > slice.Take ? new PlacePosition(page[^1].Code, page[^1].Id) : null;
        return new StorePage<PostalZoneDto, PlacePosition>(await ToDtosAsync(page, filter.Day, ct).ConfigureAwait(false), last);
    }

    public async Task<PostalZoneDto?> GetAsync(Guid id, DateOnly day, CancellationToken ct)
    {
        var row = await dbContext.PostalZones.AsNoTracking().Include(z => z.Source).Include(z => z.Places).FirstOrDefaultAsync(z => z.Id == id, ct).ConfigureAwait(false);
        return row is null ? null : (await ToDtosAsync([row], day, ct).ConfigureAwait(false))[0];
    }

    private IQueryable<PostalZoneRecord> Filter(PostalZoneFilter filter)
    {
        var query = dbContext.PostalZones.AsNoTracking();
        if (filter.CountryCode is { } country)
        {
            query = query.Where(z => dbContext.Countries.Any(c => c.Id == z.CountryPlaceId && c.Alpha2 == country));
        }

        if (filter.PlaceId is { } place)
        {
            query = query.Where(z => z.Places.Any(p => p.GeoPlaceId == place));
        }

        if (filter.CodePrefix is { } prefix)
        {
            query = query.Where(z => z.Code.StartsWith(prefix));
        }

        var day = filter.Day;
        return filter.CurrentOnly ? query.Where(z => z.ValidFrom <= day && (z.ValidTo == null || z.ValidTo >= day)) : query;
    }

    private async Task<IReadOnlyList<PostalZoneDto>> ToDtosAsync(IReadOnlyList<PostalZoneRecord> zones, DateOnly day, CancellationToken ct)
    {
        var ids = zones.SelectMany(z => z.Places).Select(p => p.GeoPlaceId).Distinct().ToArray();
        var places = await dbContext.GeoPlaces.AsNoTracking().Where(p => ids.Contains(p.Id)).ToListAsync(ct).ConfigureAwait(false);
        var tree = await PlaceTree.LoadAsync(dbContext, places, day, ct).ConfigureAwait(false);
        var refs = places.ToDictionary(p => p.Id, p => tree.NodeOf(p).Self);
        var countryIds = zones.Select(z => z.CountryPlaceId).Distinct().ToArray();
        var countries = await dbContext.Countries.AsNoTracking().Where(c => countryIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Alpha2, ct).ConfigureAwait(false);
        return [.. zones.Select(z => new PostalZoneDto(z.Id, countries[z.CountryPlaceId], z.Code, z.ValidFrom, z.ValidTo)
        {
            IsCurrent = PlaceMapper.IsCurrent(z.ValidFrom, z.ValidTo, day),
            Places = [.. z.Places.Select(p => refs[p.GeoPlaceId]).OrderBy(p => p.OfficialName, StringComparer.Ordinal).ThenBy(p => p.Id)],
            Source = new SourceRefDto(z.Source.Code, z.SourceVersion),
            License = PlaceMapper.ToLicense(z.Source),
            Version = z.Version,
            Audit = new AuditDto(z.CreatedAt, z.CreatedBy, z.UpdatedAt, z.UpdatedBy),
        })];
    }
}

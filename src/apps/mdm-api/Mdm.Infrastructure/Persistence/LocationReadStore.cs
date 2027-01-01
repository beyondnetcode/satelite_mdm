using System.Linq.Expressions;
using Mdm.Application.Locations;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Locations.DTOs;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lectura de ubicaciones, sin rastreo. El tenant lo aplica el filtro global del contexto.</summary>
internal sealed class LocationReadStore(MdmDbContext dbContext) : ILocationReadStore
{
    private const string SearchCollation = "Latin1_General_100_CI_AI";

    private static readonly byte ActiveFillingSite = (byte)FillingSiteStatus.Active.Id;

    /// <summary>Lo que hace falta para publicar una página de ubicaciones.</summary>
    private sealed record Context(AddressBook Book, Dictionary<Guid, LocationRefDto> Parents, Dictionary<string, PointLicenseDto> Licenses);

    public async Task<LocationDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct)
    {
        var rows = await Rows().Where(l => l.Id == id).ToListAsync(ct).ConfigureAwait(false);
        return (await PublishAsync(rows, today, ct).ConfigureAwait(false)).FirstOrDefault();
    }

    public async Task<LocationRows> ListAsync(LocationFilter filter, LocationWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(window);
        var query = Filter(Rows(), filter);
        if (window.After is { } after)
        {
            query = query.Where(KeysetPaging.Beyond<LocationRecord, string>(l => l.Code, (after.Code, after.Id), descending: false));
        }

        var rows = await query.OrderBy(l => l.Code).ThenBy(l => l.Id).Take(window.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(window.Take).ToList();
        var last = rows.Count > window.Take ? new LocationPosition(page[^1].Code, page[^1].Id) : null;
        return new LocationRows(await PublishAsync(page, filter.Day, ct).ConfigureAwait(false), last);
    }

    public async Task<IReadOnlyList<LocationUseDto>?> ListUsesAsync(Guid id, CancellationToken ct)
    {
        if (!await dbContext.Locations.AsNoTracking().AnyAsync(l => l.Id == id, ct).ConfigureAwait(false))
        {
            return null;
        }

        var sites = dbContext.Establishments.AsNoTracking().Where(e => e.LocationId == id)
            .Select(e => new { Kind = LocationUseDto.Establishment, e.Id, e.Code, e.Name, e.IsActive, e.PartyId });
        var fillingSites = dbContext.FillingSites.AsNoTracking().Where(s => s.LocationId == id)
            .Select(s => new { Kind = LocationUseDto.FillingSite, s.Id, s.Code, s.Name, IsActive = s.StatusId == ActiveFillingSite, s.PartyId });
        return await sites.Concat(fillingSites)
            .Join(dbContext.Parties.AsNoTracking(), u => u.PartyId, p => p.Id, (u, p) => new { u, p })
            .OrderBy(x => x.p.Code).ThenBy(x => x.u.Kind).ThenBy(x => x.u.Code)
            .Select(x => new LocationUseDto(x.u.Kind, x.u.Id, x.u.Code, x.u.Name)
            {
                IsActive = x.u.IsActive,
                PartyId = x.p.Id,
                PartyCode = x.p.Code,
                PartyLegalName = x.p.LegalName,
            })
            .ToListAsync(ct)
            .ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<LocationCandidateDto>> FindSimilarAsync(LocationLikeness likeness, DateOnly today, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(likeness);
        var found = new Dictionary<Guid, (LocationRecord Row, List<string> MatchedBy)>();
        foreach (var (reason, condition) in Conditions(likeness))
        {
            var rows = await Rows()
                .Where(l => l.CountryCode == likeness.CountryCode && l.Id != likeness.ExcludeId)
                .Where(condition)
                .OrderBy(l => l.Code).Take(LocationLikeness.MaxCandidates).ToListAsync(ct).ConfigureAwait(false);
            foreach (var row in rows)
            {
                found.TryAdd(row.Id, (row, []));
                found[row.Id].MatchedBy.Add(reason);
            }
        }

        // Primero la que coincide en más cosas.
        var best = found.Values.OrderByDescending(f => f.MatchedBy.Count).ThenBy(f => f.Row.Code, StringComparer.Ordinal).Take(LocationLikeness.MaxCandidates).ToList();
        var published = await PublishAsync([.. best.Select(f => f.Row)], today, ct).ConfigureAwait(false);
        return [.. published.Zip(best, (location, f) => new LocationCandidateDto(location, f.MatchedBy))];
    }

    public async Task<IReadOnlyList<LocationTypeDto>> ListTypesAsync(CancellationToken ct) =>
        await dbContext.LocationTypes.AsNoTracking()
            .OrderBy(t => t.Name).Select(t => new LocationTypeDto(t.Code, t.Name, t.IsActive)).ToListAsync(ct).ConfigureAwait(false);

    public async Task<PointLicenseDto?> FindStorableLicenseAsync(string sourceCode, CancellationToken ct)
    {
        var row = await dbContext.SourceLicenses.AsNoTracking().FirstOrDefaultAsync(s => s.Code == sourceCode && s.PermitsStorage, ct).ConfigureAwait(false);
        return row is null ? null : ToLicense(row);
    }

    private static PointLicenseDto ToLicense(SourceLicenseRecord row) => new(row.Code, row.Authority, row.LicenseName, row.LicenseUrl, row.AttributionText);

    private IQueryable<LocationRecord> Rows() => dbContext.Locations.AsNoTracking().Include(l => l.Identifiers);

    /// <summary>El mismo nombre; la misma primera línea en el mismo lugar; o un punto a unos cien metros.</summary>
    private static IEnumerable<(string Reason, Expression<Func<LocationRecord, bool>> Condition)> Conditions(LocationLikeness l)
    {
        if (l.Name is { } name)
        {
            yield return (LocationLikeness.ByName, x => EF.Functions.Collate(x.Name, SearchCollation) == name);
        }

        if (l.Line1 is { } line)
        {
            var place = l.GeoPlaceId;
            yield return (LocationLikeness.ByAddress, x => x.GeoPlaceId == place && EF.Functions.Collate(x.AddressLine1!, SearchCollation) == line);
        }

        if (l is { Latitude: { } latitude, Longitude: { } longitude })
        {
            var (south, north) = (latitude - LocationLikeness.NearDegrees, latitude + LocationLikeness.NearDegrees);
            var (west, east) = (longitude - LocationLikeness.NearDegrees, longitude + LocationLikeness.NearDegrees);
            yield return (LocationLikeness.ByPoint, x => x.Latitude >= south && x.Latitude <= north && x.Longitude >= west && x.Longitude <= east);
        }
    }

    private static IQueryable<LocationRecord> Filter(IQueryable<LocationRecord> query, LocationFilter f)
    {
        Expression<Func<LocationRecord, bool>>?[] conditions =
        [
            f.TypeCode is null ? null : l => l.TypeCode == f.TypeCode,
            f.CountryCode is null ? null : l => l.CountryCode == f.CountryCode,
            f.GeoPlaceId is null ? null : l => l.GeoPlaceId == f.GeoPlaceId,
            f.Status is null ? null : HasStatus((byte)f.Status.Id),
            f.Identifier is null ? null : HasIdentifier(f.Identifier, f.Day),
            string.IsNullOrEmpty(f.Search) ? null : Matches(f.Search, f.Day),
        ];
        return conditions.OfType<Expression<Func<LocationRecord, bool>>>().Aggregate(query, (filtered, condition) => filtered.Where(condition));
    }

    private static Expression<Func<LocationRecord, bool>> HasStatus(byte status) => l => l.StatusId == status;

    private static Expression<Func<LocationRecord, bool>> HasIdentifier(LocationIdentifierKey key, DateOnly day)
    {
        var (scheme, value, system) = key;
        return l => l.Identifiers.Any(i => i.Scheme == scheme && i.Value == value && (system == null || i.ExternalSystemId == system)
            && i.ValidFrom <= day && (i.ValidTo == null || i.ValidTo >= day));
    }

    private static Expression<Func<LocationRecord, bool>> Matches(string text, DateOnly day) => l =>
        EF.Functions.Collate(l.Code, SearchCollation).Contains(text)
        || EF.Functions.Collate(l.Name, SearchCollation).Contains(text)
        || (l.AddressLine1 != null && EF.Functions.Collate(l.AddressLine1, SearchCollation).Contains(text))
        || l.Identifiers.Any(i => i.Value == text && i.ValidFrom <= day && (i.ValidTo == null || i.ValidTo >= day));

    private async Task<IReadOnlyList<LocationDto>> PublishAsync(IReadOnlyCollection<LocationRecord> rows, DateOnly day, CancellationToken ct)
    {
        var book = await AddressBook.LoadAsync(dbContext, [.. rows.Select(l => (l.CountryCode, l.GeoPlaceId))], day, ct).ConfigureAwait(false);
        var parentIds = rows.Select(l => l.ParentLocationId).OfType<Guid>().Distinct().ToArray();
        var parents = parentIds.Length == 0 ? [] : await LocationRefs.LoadAsync(dbContext, parentIds, ct).ConfigureAwait(false);
        var sourceCodes = rows.Select(l => l.PointSourceCode).OfType<string>().Distinct().ToArray();
        var licenses = sourceCodes.Length == 0
            ? []
            : await dbContext.SourceLicenses.AsNoTracking().Where(s => sourceCodes.Contains(s.Code)).ToDictionaryAsync(s => s.Code, ToLicense, ct).ConfigureAwait(false);
        return [.. rows.Select(l => ToDto(l, day, new Context(book, parents, licenses)))];
    }

    private static GeoPointDto ToDto(GeoPoint point, Dictionary<string, PointLicenseDto> licenses) =>
        new(point.Latitude, point.Longitude, point.ElevationMeters, point.Precision.Name)
        {
            Source = point.Source.Name,
            SourceCode = point.SourceCode,
            License = point.SourceCode is { } code ? licenses.GetValueOrDefault(code) : null,
            CapturedAt = point.CapturedAt,
        };

    private static LocationDto ToDto(LocationRecord row, DateOnly day, Context context)
    {
        var location = LocationRecordMapper.ToLocation(row);
        var data = location.Data;
        return new LocationDto(row.Id, row.Code, row.Name, row.TypeCode)
        {
            CountryCode = row.CountryCode,
            Status = location.Status.Name,
            Version = row.Version,
            GeoPlaceId = row.GeoPlaceId,
            GeoPlace = AddressWriting.PlaceOf(context.Book.PlaceOf(row.GeoPlaceId)),
            Address = data.Address is { } address ? ToDto(address, context.Book) : null,
            Point = data.Point is { } point ? ToDto(point, context.Licenses) : null,
            ParentLocationId = row.ParentLocationId,
            Parent = row.ParentLocationId is { } parent ? context.Parents.GetValueOrDefault(parent) : null,
            ValidFrom = row.ValidFrom,
            ValidTo = row.ValidTo,
            IsUsable = location.IsUsableOn(day),
            Identifiers = [.. location.Identifiers.Select(i => new LocationIdentifierDto(i.Id, i.Key.Scheme, i.Key.Value, i.Key.ExternalSystemId)
            {
                ValidFrom = i.Validity.From,
                ValidTo = i.Validity.To,
                IsCurrent = i.Validity.Includes(day),
            })],
            CreatedAt = row.CreatedAt,
            CreatedBy = row.CreatedBy,
            UpdatedAt = row.UpdatedAt,
            UpdatedBy = row.UpdatedBy,
        };
    }

    private static LocationAddressDto ToDto(PostalAddress address, AddressBook book) => new(address.Line1)
    {
        Line2 = address.Line2,
        LocalityText = address.LocalityText,
        AdministrativeAreaText = address.AdministrativeAreaText,
        PostalCode = address.PostalCode,
        Reference = address.Reference,
        FormattedLines = AddressWriting.LinesOf(address, book.PlaceOf(address.GeoPlaceId), book.FormatOf(address.CountryCode)),
    };
}

internal static class LocationRefs
{
    /// <summary>Código y nombre de unas ubicaciones.</summary>
    public static Task<Dictionary<Guid, LocationRefDto>> LoadAsync(MdmDbContext db, Guid[] ids, CancellationToken ct) =>
        db.Locations.AsNoTracking().Where(l => ids.Contains(l.Id)).ToDictionaryAsync(l => l.Id, l => new LocationRefDto(l.Id, l.Code, l.Name), ct);
}

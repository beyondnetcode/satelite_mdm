using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Parties;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Geography;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Formato, niveles y lugar de una dirección, sin rastreo. Son datos de la plataforma, los mismos para todo tenant (D-069).</summary>
internal sealed class AddressReadStore(MdmDbContext dbContext) : IAddressReadStore
{
    public async Task<AddressFormatDto?> GetFormatAsync(string countryCode, CancellationToken ct)
    {
        var row = await AddressFormats.Declared(dbContext, [countryCode]).FirstOrDefaultAsync(ct).ConfigureAwait(false);
        return row is null
            ? null
            : new AddressFormatDto(
                countryCode,
                AddressFormats.ToFormat(row),
                IsGeneric: false,
                row.Version,
                new AuditDto(row.CreatedAt, row.CreatedBy, row.UpdatedAt, row.UpdatedBy));
    }

    public async Task<AddressGeography> DescribeAsync(AddressLookup lookup, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(lookup);
        var (country, placeId, day) = lookup;
        var hasLadder = await dbContext.CountryTerritorialLevels.AsNoTracking()
            .AnyAsync(l => l.IsAddressLevel && dbContext.Countries.Any(c => c.Id == l.CountryId && c.Alpha2 == country), ct)
            .ConfigureAwait(false);
        var format = await AddressFormats.Declared(dbContext, [country]).FirstOrDefaultAsync(ct).ConfigureAwait(false);
        var geography = new AddressGeography(hasLadder, format is null ? AddressFormat.Generic : AddressFormats.ToFormat(format));
        var place = placeId is { } id
            ? await dbContext.GeoPlaces.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct).ConfigureAwait(false)
            : null;
        if (place is null)
        {
            return geography;
        }

        var tree = await PlaceTree.LoadAsync(dbContext, [place], day, ct).ConfigureAwait(false);
        return geography with { Place = tree.NodeOf(place), IsAddressLevel = tree.IsAddressLevel(place) };
    }
}

/// <summary>Los lugares y los formatos de unas direcciones ya guardadas, leídos de una vez.</summary>
internal sealed class AddressBook
{
    private readonly Dictionary<Guid, PlaceNodeDto> _places;
    private readonly Dictionary<string, AddressFormat> _formats;

    private AddressBook(Dictionary<Guid, PlaceNodeDto> places, Dictionary<string, AddressFormat> formats) => (_places, _formats) = (places, formats);

#pragma warning disable S107 // Dónde leer, qué direcciones, a qué fecha y la cancelación.
    public static async Task<AddressBook> LoadAsync(MdmDbContext db, IReadOnlyCollection<(string CountryCode, Guid? GeoPlaceId)> addresses, DateOnly day, CancellationToken ct)
#pragma warning restore S107
    {
        if (addresses.Count == 0)
        {
            return new AddressBook([], []);
        }

        var ids = addresses.Select(a => a.GeoPlaceId).OfType<Guid>().Distinct().ToArray();
        var places = await db.GeoPlaces.AsNoTracking().Where(p => ids.Contains(p.Id)).ToListAsync(ct).ConfigureAwait(false);
        var tree = await PlaceTree.LoadAsync(db, places, day, ct).ConfigureAwait(false);

        var codes = addresses.Select(a => a.CountryCode).Distinct().ToArray();
        var countries = await db.Countries.AsNoTracking().Where(c => codes.Contains(c.Alpha2)).ToDictionaryAsync(c => c.Id, c => c.Alpha2, ct).ConfigureAwait(false);
        var formats = await AddressFormats.Declared(db, codes).ToListAsync(ct).ConfigureAwait(false);
        return new AddressBook(places.ToDictionary(p => p.Id, tree.NodeOf), formats.ToDictionary(f => countries[f.CountryId], AddressFormats.ToFormat));
    }

    public AddressDto Publish(PostalAddress address) => AddressTexts.Publish(
        address,
        PlaceOf(address.GeoPlaceId),
        FormatOf(address.CountryCode));

    public PlaceNodeDto? PlaceOf(Guid? id) => id is { } known ? _places.GetValueOrDefault(known) : null;

    public AddressFormat FormatOf(string countryCode) => _formats.GetValueOrDefault(countryCode, AddressFormat.Generic);
}

internal static class AddressFormats
{
    public static IQueryable<AddressFormatRecord> Declared(MdmDbContext db, string[] countryCodes) => db.AddressFormats.AsNoTracking()
        .Include(f => f.Fields)
        .Where(f => db.Countries.Any(c => c.Id == f.CountryId && countryCodes.Contains(c.Alpha2)));

    public static AddressFormat ToFormat(AddressFormatRecord row) => new(
        [.. row.Fields.OrderBy(f => f.LineNumber).ThenBy(f => f.Position).Select(f => new AddressFormatField(
            DomainEnumeration.FromValue<AddressField>(f.FieldId) ?? throw new InvalidOperationException($"Parte de dirección {f.FieldId} desconocida."),
            f.LineNumber,
            f.Label,
            f.IsRequired))]);
}

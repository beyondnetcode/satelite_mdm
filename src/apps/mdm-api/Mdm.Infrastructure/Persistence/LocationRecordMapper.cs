using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Infrastructure.Persistence.Records;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Traducción entre la ubicación y sus filas.</summary>
internal static class LocationRecordMapper
{
    public static Location ToLocation(LocationRecord row) => Location.Load(new LocationSnapshot(row.Id, row.Code, ToData(row), Of<LocationStatus>(row.StatusId))
    {
        Audit = AuditMapper.ToProps(row),
        Version = row.Version,
        Identifiers = [.. row.Identifiers.OrderBy(i => i.Scheme, StringComparer.Ordinal).ThenBy(i => i.ValidFrom).ThenBy(i => i.Id)
            .Select(i => new LocationIdentifier(i.Id, new LocationIdentifierKey(i.Scheme, i.Value, i.ExternalSystemId), new Validity(i.ValidFrom, i.ValidTo)))],
    });

    public static LocationData ToData(LocationRecord row) => new(row.Name, row.TypeCode, row.CountryCode)
    {
        GeoPlaceId = row.GeoPlaceId,
        ParentLocationId = row.ParentLocationId,
        Validity = new Validity(row.ValidFrom, row.ValidTo),
        Lines = row.AddressLine1 is null ? null : new AddressLines(row.AddressLine1)
        {
            Line2 = row.AddressLine2,
            LocalityText = row.LocalityText,
            AdministrativeAreaText = row.AdministrativeAreaText,
            PostalCode = row.PostalCode,
            Reference = row.AddressReference,
        },
        Point = row.Latitude is not { } latitude ? null : new GeoPoint(latitude, row.Longitude!.Value)
        {
            ElevationMeters = row.ElevationMeters,
            Precision = Of<GeoPrecision>(row.PointPrecisionId!.Value),
            Source = Of<GeoPointSource>(row.PointSourceId!.Value),
            SourceCode = row.PointSourceCode,
            CapturedAt = row.PointCapturedAt!.Value,
        },
    };

    /// <summary>Vuelca el agregado sobre su fila, nueva o rastreada: EF emite solo lo que cambió.</summary>
    public static void Apply(Location location, LocationRecord row)
    {
        var data = location.Data;
        row.Code = location.Code.GetValue();
        row.Name = data.Name;
        row.TypeCode = data.TypeCode;
        row.CountryCode = data.CountryCode;
        row.ParentLocationId = data.ParentLocationId;
        (row.ValidFrom, row.ValidTo) = data.Validity;
        row.StatusId = (byte)location.Status.Id;
        row.Version = location.Version;
        AuditMapper.Apply(location.Audit.GetValue(), row);
        if (row.GeoPlaceId != data.GeoPlaceId)
        {
            (row.GeoPlaceId, row.PlacedAt) = (data.GeoPlaceId, data.GeoPlaceId is null ? null : row.UpdatedAt ?? row.CreatedAt);
        }

        Apply(data.Lines, row);
        Apply(data.Point, row);
        foreach (var item in location.Identifiers)
        {
            var current = row.Identifiers.Find(i => i.Id == item.Id);
            if (current is null)
            {
                current = new LocationIdentifierRecord { Id = item.Id, TenantId = row.TenantId, LocationId = row.Id };
                row.Identifiers.Add(current);
            }

            (current.Scheme, current.Value, current.ExternalSystemId) = item.Key;
            (current.ValidFrom, current.ValidTo) = item.Validity;
        }
    }

    private static void Apply(AddressLines? lines, LocationRecord row)
    {
        row.AddressLine1 = lines?.Line1;
        row.AddressLine2 = lines?.Line2;
        row.LocalityText = lines?.LocalityText;
        row.AdministrativeAreaText = lines?.AdministrativeAreaText;
        row.PostalCode = lines?.PostalCode;
        row.AddressReference = lines?.Reference;
    }

    private static void Apply(GeoPoint? point, LocationRecord row)
    {
        row.Latitude = point?.Latitude;
        row.Longitude = point?.Longitude;
        row.ElevationMeters = point?.ElevationMeters;
        row.PointPrecisionId = (byte?)point?.Precision.Id;
        row.PointSourceId = (byte?)point?.Source.Id;
        row.PointSourceCode = point?.SourceCode;
        row.PointCapturedAt = point?.CapturedAt;
    }

    private static T Of<T>(byte id)
        where T : DomainEnumeration =>
        DomainEnumeration.FromValue<T>(id) ?? throw new InvalidOperationException($"Identificador {id} desconocido en {typeof(T).Name}.");
}

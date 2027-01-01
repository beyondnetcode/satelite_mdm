using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Traducción entre un lugar de llenado y sus filas.</summary>
internal static class FillingSiteRecordMapper
{
    public static FillingSite ToFillingSite(FillingSiteRecord row) => new(
        row.Id,
        row.EstablishmentId,
        row.Code,
        new FillingSiteData(row.KindCode, row.Name, PartyRecordMapper.ValidityOf(row))
        {
            Point = row.Latitude is null ? null : new FillingPoint(row.Latitude, row.Longitude, row.GeofenceRadiusMeters),
            LocationId = row.LocationId,
            AccessReference = row.AccessReference,
            MaxSimultaneousContainers = row.MaxSimultaneousContainers,
            AcceptsReefer = row.AcceptsReefer,
            AcceptsDangerousGoods = row.AcceptsDangerousGoods,
            ScheduleNotes = row.ScheduleNotes,
            Observations = row.Observations,
        },
        PartyRecordMapper.Of<FillingSiteStatus>(row.StatusId))
    {
        Zones = [.. row.Zones.OrderBy(z => z.Code, StringComparer.Ordinal).Select(ToZone)],
        Closure = row.ClosedAt is { } at ? new EstablishmentClosure(at, row.ClosedBy ?? string.Empty) : null,
        Audit = new PartAudit(row.CreatedAt, row.CreatedBy) { UpdatedAt = row.UpdatedAt, UpdatedBy = row.UpdatedBy },
    };

    public static void Apply(FillingSite item, FillingSiteRecord row)
    {
        var data = item.Data;
        row.EstablishmentId = item.EstablishmentId;
        row.Code = item.Code;
        row.Name = data.Name;
        row.KindCode = data.KindCode;
        row.StatusId = (byte)item.Status.Id;
        row.Latitude = data.Point?.Latitude;
        row.Longitude = data.Point?.Longitude;
        row.GeofenceRadiusMeters = data.Point?.GeofenceRadiusMeters;
        row.LocationId = data.LocationId;
        row.AccessReference = data.AccessReference;
        row.MaxSimultaneousContainers = (byte?)data.MaxSimultaneousContainers;
        row.AcceptsReefer = data.AcceptsReefer;
        row.AcceptsDangerousGoods = data.AcceptsDangerousGoods;
        row.ScheduleNotes = data.ScheduleNotes;
        row.Observations = data.Observations;
        PartyRecordMapper.SetValidity(row, data.Validity);
        (row.ClosedAt, row.ClosedBy) = (item.Closure?.At, item.Closure?.By);
        (row.CreatedAt, row.CreatedBy) = (item.Audit.CreatedAt, item.Audit.CreatedBy);
        (row.UpdatedAt, row.UpdatedBy) = (item.Audit.UpdatedAt, item.Audit.UpdatedBy);

        // Una zona no se borra: se añade, se corrige o se desactiva.
        foreach (var zone in item.Zones)
        {
            var current = row.Zones.Find(z => z.Id == zone.Id);
            if (current is null)
            {
                current = new FillingZoneRecord { Id = zone.Id, TenantId = row.TenantId, FillingSiteId = row.Id };
                row.Zones.Add(current);
            }

            current.Code = zone.Code;
            current.Name = zone.Data.Name;
            current.MaxSimultaneousContainers = (byte?)zone.Data.MaxSimultaneousContainers;
            current.Observations = zone.Data.Observations;
            current.StatusId = (byte)zone.Status.Id;
        }
    }

    private static FillingZone ToZone(FillingZoneRecord row) => new(
        row.Id,
        row.Code,
        new FillingZoneData(row.Name) { MaxSimultaneousContainers = row.MaxSimultaneousContainers, Observations = row.Observations },
        PartyRecordMapper.Of<FillingZoneStatus>(row.StatusId));
}

namespace Mdm.Domain.Parties;

/// <content>Lugares y zonas de llenado de las sedes (F-03 a F-11, D-118).</content>
public sealed partial class Party
{
    public FillingSite? FindFillingSite(Guid id) => _fillingSites.Find(s => s.Id == id);

    /// <summary>Abre un lugar en una sede abierta; exige la Party activa.</summary>
    public Result<Guid> OpenFillingSite(NewFillingSite data, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        ArgumentNullException.ThrowIfNull(operation);
        var establishment = FindEstablishment(data.EstablishmentId);
        if (establishment is null)
        {
            return Result<Guid>.Failure(PartyErrors.NotFound);
        }

        var code = data.Code.GetValue();
        var error = data.Code.FirstErrorCode()
            ?? FillingSiteDetails.Create(data.Data).FirstErrorCode()
            ?? CheckFillingSiteValue(data.Data, null, operation)
            ?? CheckDangerousGoods(data.Data, data.DangerousGoodsCodes)
            ?? CheckFillingLocation(data.Data.LocationId, null, operation)
            ?? CheckActive()
            ?? CheckOpen(establishment)
            ?? (_fillingSites.Exists(s => s.Code == code) ? PartyFillingSiteErrors.CodeNotUnique : null);
        return Write(operation, error, () =>
        {
            var opened = new FillingSite(Guid.NewGuid(), data.EstablishmentId, code, data.Data, FillingSiteStatus.Active)
            {
                Audit = new PartAudit(operation.Now, operation.Actor.GetValue()),
            };
            _fillingSites.Add(opened);
            return opened.Id;
        });
    }

    /// <summary>Reemplaza lo editable de un lugar no cerrado, también con la Party suspendida. Lo que ya tenía y dejó de ofrecerse se conserva.</summary>
    public Result ChangeFillingSite(Guid id, FillingSiteChange change, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(change);
        ArgumentNullException.ThrowIfNull(operation);
        var current = FindFillingSite(id);
        if (current is null)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        var data = change.KeepsLocation ? change.Data with { LocationId = current.Data.LocationId } : change.Data;
        var error = FillingSiteDetails.Create(data).FirstErrorCode()
            ?? CheckFillingSiteValue(data, current, operation)
            ?? CheckDangerousGoods(data, change.DangerousGoodsCodes)
            ?? CheckFillingLocation(data.LocationId, current, operation)
            ?? CheckCapacities(data.MaxSimultaneousContainers, current.Zones.Where(z => z.Status == FillingZoneStatus.Active).Select(z => z.Data))
            ?? CheckNotClosed(current);
        return Write(operation, error, () => Replace(_fillingSites, current, current with { Data = data, Audit = current.Audit.ChangedBy(operation) }));
    }

    public Result DeactivateFillingSite(Guid id, PartyOperation operation) => MoveFillingSite(
        id,
        operation,
        site => CheckNotClosed(site) ?? (CanTransitionTo(site.Status, FillingSiteStatus.Inactive) ? null : PartyFillingSiteErrors.AlreadyInactive),
        site => site with { Status = FillingSiteStatus.Inactive, Audit = site.Audit.ChangedBy(operation) });

    /// <summary>Exige la Party activa y la sede abierta.</summary>
    public Result ReactivateFillingSite(Guid id, PartyOperation operation) => MoveFillingSite(
        id,
        operation,
        site => CheckActive()
            ?? CheckNotClosed(site)
            ?? CheckOpen(FindEstablishment(site.EstablishmentId)!)
            ?? (CanTransitionTo(site.Status, FillingSiteStatus.Active) ? null : PartyFillingSiteErrors.AlreadyActive),
        site => site with { Status = FillingSiteStatus.Active, Audit = site.Audit.ChangedBy(operation) });

    /// <summary>Cierre definitivo, con sus zonas; el código sigue ocupado.</summary>
    public Result CloseFillingSite(Guid id, PartyOperation operation) =>
        MoveFillingSite(id, operation, CheckNotClosed, site => site.Close(operation));

    /// <summary>Añade una zona; exige la Party activa y el lugar no cerrado. Su código no se repite en el lugar (<c>INV-PTY-25</c>).</summary>
    public Result<Guid> AddFillingZone(Guid siteId, (FillingZoneCode Code, FillingZoneData Data) zone, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(zone.Code);
        ArgumentNullException.ThrowIfNull(zone.Data);
        ArgumentNullException.ThrowIfNull(operation);
        var site = FindFillingSite(siteId);
        if (site is null)
        {
            return Result<Guid>.Failure(PartyErrors.NotFound);
        }

        var code = zone.Code.GetValue();
        var error = zone.Code.FirstErrorCode()
            ?? FillingZoneDetails.Create(zone.Data).FirstErrorCode()
            ?? CheckCapacities(site.Data.MaxSimultaneousContainers, [zone.Data])
            ?? CheckActive()
            ?? CheckNotClosed(site)
            ?? (site.Zones.Any(z => z.Code == code) ? PartyFillingSiteErrors.ZoneCodeNotUnique : null);
        return Write(operation, error, () =>
        {
            var added = new FillingZone(Guid.NewGuid(), code, zone.Data, FillingZoneStatus.Active);
            Replace(_fillingSites, site, site with { Zones = [.. site.Zones, added] });
            return added.Id;
        });
    }

    /// <summary>Nombre, capacidad y observaciones de una zona, también con la Party suspendida.</summary>
    public Result ChangeFillingZone((Guid SiteId, Guid ZoneId) target, FillingZoneData data, PartyOperation operation)
    {
        ArgumentNullException.ThrowIfNull(data);
        return ChangeZone(
            target,
            operation,
            (site, _) => FillingZoneDetails.Create(data).FirstErrorCode()
                ?? CheckCapacities(site.Data.MaxSimultaneousContainers, [data])
                ?? CheckNotClosed(site),
            zone => zone with { Data = data });
    }

    public Result DeactivateFillingZone((Guid SiteId, Guid ZoneId) target, PartyOperation operation) => ChangeZone(
        target,
        operation,
        (site, zone) => CheckNotClosed(site)
            ?? (CanTransitionTo(zone.Status, FillingZoneStatus.Inactive) ? null : PartyFillingSiteErrors.ZoneAlreadyInactive),
        zone => zone with { Status = FillingZoneStatus.Inactive });

    /// <summary>Exige la Party activa y el lugar no cerrado. Su capacidad vuelve a caber en la del lugar, que pudo bajar mientras no contaba (<c>INV-PTY-26</c>).</summary>
    public Result ReactivateFillingZone((Guid SiteId, Guid ZoneId) target, PartyOperation operation) => ChangeZone(
        target,
        operation,
        (site, zone) => CheckCapacities(site.Data.MaxSimultaneousContainers, [zone.Data])
            ?? CheckActive()
            ?? CheckNotClosed(site)
            ?? (CanTransitionTo(zone.Status, FillingZoneStatus.Active) ? null : PartyFillingSiteErrors.ZoneAlreadyActive),
        zone => zone with { Status = FillingZoneStatus.Active });

    private void CloseFillingSitesOf(Guid establishmentId, PartyOperation operation)
    {
        foreach (var site in _fillingSites.FindAll(s => s.EstablishmentId == establishmentId && s.Status != FillingSiteStatus.Closed))
        {
            Replace(_fillingSites, site, site.Close(operation));
        }
    }

#pragma warning disable S107 // El lugar, quién escribe, qué lo impide y en qué queda.
    private Result MoveFillingSite(Guid id, PartyOperation operation, Func<FillingSite, string?> check, Func<FillingSite, FillingSite> change)
#pragma warning restore S107
    {
        ArgumentNullException.ThrowIfNull(operation);
        var site = FindFillingSite(id);
        return site is null ? Result.Failure(PartyErrors.NotFound) : Write(operation, check(site), () => Replace(_fillingSites, site, change(site)));
    }

#pragma warning disable S107 // La zona, quién escribe, qué lo impide y en qué queda.
    private Result ChangeZone(
        (Guid SiteId, Guid ZoneId) target, PartyOperation operation, Func<FillingSite, FillingZone, string?> check, Func<FillingZone, FillingZone> change)
#pragma warning restore S107
    {
        ArgumentNullException.ThrowIfNull(operation);
        var site = FindFillingSite(target.SiteId);
        if (site?.FindZone(target.ZoneId) is not { } zone)
        {
            return Result.Failure(PartyErrors.NotFound);
        }

        return Write(
            operation,
            check(site, zone),
            () => Replace(_fillingSites, site, site with { Zones = [.. site.Zones.Select(z => z.Id == zone.Id ? change(zone) : z)] }));
    }

    /// <summary>Un tipo inexistente o desactivado solo se admite si el lugar ya lo tenía.</summary>
    private static string? CheckFillingSiteValue(FillingSiteData data, FillingSite? current, PartyOperation operation) =>
        data.KindCode == current?.Data.KindCode || operation.Catalogs.FillingSiteKinds.Contains(data.KindCode) ? null : PartyFillingSiteErrors.KindNotSupported;

    /// <summary>Sin la marca no se precisan IMO; con ella, hoy ninguno está en un catálogo de MDM (G-801).</summary>
    private static string? CheckDangerousGoods(FillingSiteData data, IReadOnlyList<string> codes)
    {
        if (codes.Count == 0)
        {
            return null;
        }

        return data.AcceptsDangerousGoods ? PartyFillingSiteErrors.DangerousGoodsUnknown : PartyFillingSiteErrors.DangerousGoodsNotAccepted;
    }

    /// <summary>Una ubicación inactiva no admite usos nuevos, pero el lugar que ya la usa la conserva.</summary>
    private static string? CheckFillingLocation(Guid? id, FillingSite? current, PartyOperation operation)
    {
        if (id is null || id == current?.Data.LocationId)
        {
            return null;
        }

        return operation.Facts.Location switch
        {
            null => PartyFillingSiteErrors.LocationNotFound,
            { IsUsable: false } => PartyFillingSiteErrors.LocationNotUsable,
            _ => null,
        };
    }

    /// <summary><c>INV-PTY-26</c>: ninguna zona activa supera la capacidad del lugar, si el lugar la declara.</summary>
    private static string? CheckCapacities(int? siteCapacity, IEnumerable<FillingZoneData> zones) =>
        siteCapacity is { } limit && zones.Any(z => z.MaxSimultaneousContainers > limit) ? PartyFillingSiteErrors.CapacityExceedsSite : null;

    private static string? CheckOpen(Establishment establishment) => establishment.IsClosed ? PartyFillingSiteErrors.EstablishmentClosed : null;

    private string? CheckNotClosed(FillingSite site) =>
        CheckWritable() ?? (site.Status == FillingSiteStatus.Closed ? PartyFillingSiteErrors.Closed : null);
}

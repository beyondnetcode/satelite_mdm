using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>
/// Lo nuevo que dependía de algo que se borra se conserva y se desliga antes: así no se pierde un dato nuevo ni sobrevive uno que el tenant pidió
/// borrar. En todos los casos sube la versión.
/// </summary>
internal sealed class DetachSteps(ErasureData data)
{
    /// <summary>
    /// La asociación de un servicio con una empresa (D-120) sale con la empresa. El servicio sube su versión, sin evento en su historial: no lo hizo
    /// nadie.
    /// </summary>
    public async Task<Guid?> ServicesAsync(ErasureBatch batch, CancellationToken ct)
    {
        var companies = data.Erased<PartyRecord>();
        var assignments = data.Own<ServiceUsageAssignmentRecord>().Where(a => companies.Any(p => p.Id == a.PartyId));
        var ids = await ErasureData.TakeAsync(data.Kept<ServiceRecord>().Where(s => assignments.Any(a => a.ServiceId == s.Id)).Select(s => s.Id), batch, ct).ConfigureAwait(false);
        if (ids.Count == 0)
        {
            return null;
        }

        await data.Own<ServiceRecord>().Where(s => ids.Contains(s.Id))
            .ExecuteUpdateAsync(setters => setters.SetProperty(s => s.Version, s => s.Version + 1), ct).ConfigureAwait(false);
        await assignments.Where(a => ids.Contains(a.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.AnnounceServicesAsync(ids, ct).ConfigureAwait(false);
        return ids[^1];
    }

    /// <summary>
    /// El rol de un socio ante una empresa que se borra también se borra: dejarlo sin empresa lo ampliaría a todo el tenant. Con él salen sus
    /// referencias externas y las unidades de negocio que habilita.
    /// </summary>
    public async Task<Guid?> RolesAsync(ErasureBatch batch, CancellationToken ct)
    {
        var companies = data.Erased<PartyRecord>();
        var orphans = data.Own<PartyRoleRecord>().Where(r => companies.Any(p => p.Id == r.CompanyPartyId));
        var ids = await ErasureData.TakeAsync(data.Kept<PartyRecord>().Where(p => orphans.Any(r => r.PartyId == p.Id)).Select(p => p.Id), batch, ct).ConfigureAwait(false);
        if (ids.Count == 0)
        {
            return null;
        }

        var roles = orphans.Where(r => ids.Contains(r.PartyId));
        await data.TouchPartiesAsync(ids, ct).ConfigureAwait(false);
        await data.Own<ExternalReferenceRecord>().Where(x => roles.Any(r => r.Id == x.PartyRoleId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.EraseUnitsAsync(data.Own<PartyBusinessUnitRecord>().Where(a => roles.Any(r => r.Id == a.PartyRoleId)), ct).ConfigureAwait(false);
        await roles.ExecuteDeleteAsync(ct).ConfigureAwait(false);
        return ids[^1];
    }

    /// <summary>Una sede que usaba una ubicación que se borra se queda con su dirección como propia, y un lugar de llenado deja de nombrarla.</summary>
    public async Task<Guid?> SitesAsync(ErasureBatch batch, CancellationToken ct)
    {
        var erased = data.Erased<LocationRecord>();
        var sites = data.Own<EstablishmentRecord>().Where(e => erased.Any(l => l.Id == e.LocationId));
        var fillingSites = data.Own<FillingSiteRecord>().Where(s => erased.Any(l => l.Id == s.LocationId));
        var ids = await ErasureData.TakeAsync(
            data.Kept<PartyRecord>().Where(p => sites.Any(e => e.PartyId == p.Id) || fillingSites.Any(s => s.PartyId == p.Id)).Select(p => p.Id), batch, ct).ConfigureAwait(false);
        if (ids.Count == 0)
        {
            return null;
        }

        await data.TouchPartiesAsync(ids, ct).ConfigureAwait(false);
        await fillingSites.Where(s => ids.Contains(s.PartyId)).ExecuteUpdateAsync(setters => setters.SetProperty(s => s.LocationId, (Guid?)null), ct).ConfigureAwait(false);
        await TakeAddressAsync(sites.Where(e => ids.Contains(e.PartyId)), erased, ct).ConfigureAwait(false);
        return ids[^1];
    }

    /// <summary>Una ubicación que estaba dentro de otra que se borra queda suelta.</summary>
    public async Task<Guid?> LocationsAsync(ErasureBatch batch, CancellationToken ct)
    {
        var erased = data.Erased<LocationRecord>();
        var ids = await ErasureData.TakeAsync(
            data.Kept<LocationRecord>().Where(l => erased.Any(parent => parent.Id == l.ParentLocationId)).Select(l => l.Id), batch, ct).ConfigureAwait(false);
        if (ids.Count == 0)
        {
            return null;
        }

        await data.Own<LocationRecord>().Where(l => ids.Contains(l.Id)).ExecuteUpdateAsync(
            setters => setters.SetProperty(l => l.ParentLocationId, (Guid?)null).SetProperty(l => l.Version, l => l.Version + 1), ct).ConfigureAwait(false);
        await data.AnnounceLocationsAsync(ids, ct).ConfigureAwait(false);
        return ids[^1];
    }

    /// <summary>Una sola sentencia: SQL Server lee la ubicación anterior en todas las columnas y comprueba CK_Establishments_Location al final.</summary>
    private static Task TakeAddressAsync(IQueryable<EstablishmentRecord> sites, IQueryable<LocationRecord> erased, CancellationToken ct) => sites.ExecuteUpdateAsync(
        setters => setters
            .SetProperty(e => e.AddressLine1, e => erased.First(l => l.Id == e.LocationId).AddressLine1)
            .SetProperty(e => e.AddressLine2, e => erased.First(l => l.Id == e.LocationId).AddressLine2)
            .SetProperty(e => e.AddressCountryCode, e => erased.First(l => l.Id == e.LocationId).CountryCode)
            .SetProperty(e => e.GeoPlaceId, e => erased.First(l => l.Id == e.LocationId).GeoPlaceId)
            .SetProperty(e => e.PlacedAt, e => erased.First(l => l.Id == e.LocationId).GeoPlaceId == null
                ? null
                : erased.First(l => l.Id == e.LocationId).PlacedAt ?? erased.First(l => l.Id == e.LocationId).CreatedAt)
            .SetProperty(e => e.LocalityText, e => erased.First(l => l.Id == e.LocationId).LocalityText)
            .SetProperty(e => e.AdministrativeAreaText, e => erased.First(l => l.Id == e.LocationId).AdministrativeAreaText)
            .SetProperty(e => e.PostalCode, e => erased.First(l => l.Id == e.LocationId).PostalCode)
            .SetProperty(e => e.AddressReference, e => erased.First(l => l.Id == e.LocationId).AddressReference)
            .SetProperty(e => e.LocationId, (Guid?)null),
        ct);
}

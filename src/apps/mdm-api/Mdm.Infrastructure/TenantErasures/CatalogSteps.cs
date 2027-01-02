using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>Los servicios, las ubicaciones, los sistemas externos y lo decidido sobre direcciones que ya no existen.</summary>
internal sealed class CatalogSteps(ErasureData data)
{
    /// <summary>Los servicios (D-111), cada uno con sus usos, sus tratamientos, sus asociaciones, su historial, que es parte de él, y sus referencias externas.</summary>
    public async Task<Guid?> ServicesAsync(ErasureBatch batch, CancellationToken ct)
    {
        var ids = await ErasureData.TakeAsync(data.Erased<ServiceRecord>().Select(s => s.Id), batch, ct).ConfigureAwait(false);
        if (ids.Count == 0)
        {
            return null;
        }

        await data.Own<ExternalReferenceRecord>().Where(r => r.ServiceId != null && ids.Contains(r.ServiceId.Value)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.Own<ServiceHistoryRecord>().Where(h => ids.Contains(h.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.Own<ServiceUsageAssignmentRecord>().Where(a => ids.Contains(a.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.Own<ServiceTaxTreatmentRecord>().Where(t => ids.Contains(t.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.Own<ServiceUsageRecord>().Where(u => ids.Contains(u.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.Own<ServiceRecord>().Where(s => ids.Contains(s.Id)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.AnnounceRemovedAsync(OutboxStreams.Service, ids, ct).ConfigureAwait(false);
        return ids[^1];
    }

    /// <summary>Las ubicaciones que se van a borrar sueltan antes a la que las contiene. No sube su versión ni se avisa: su baja sale después.</summary>
    public async Task<Guid?> ParentsAsync(ErasureBatch batch, CancellationToken ct)
    {
        var ids = await ErasureData.TakeAsync(data.Erased<LocationRecord>().Where(l => l.ParentLocationId != null).Select(l => l.Id), batch, ct).ConfigureAwait(false);
        await data.Own<LocationRecord>().Where(l => ids.Contains(l.Id))
            .ExecuteUpdateAsync(setters => setters.SetProperty(l => l.ParentLocationId, (Guid?)null), ct).ConfigureAwait(false);
        return ids.Count == 0 ? null : ids[^1];
    }

    public async Task<Guid?> LocationsAsync(ErasureBatch batch, CancellationToken ct)
    {
        var ids = await ErasureData.TakeAsync(data.Erased<LocationRecord>().Select(l => l.Id), batch, ct).ConfigureAwait(false);
        if (ids.Count == 0)
        {
            return null;
        }

        await data.Own<LocationIdentifierRecord>().Where(i => ids.Contains(i.LocationId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.Own<LocationRecord>().Where(l => ids.Contains(l.Id)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.AnnounceRemovedAsync(OutboxStreams.Location, ids, ct).ConfigureAwait(false);
        return ids[^1];
    }

    /// <summary>
    /// Una referencia externa a un sistema que se borra (D-118) sale con él, aunque su objeto sea nuevo: sin sistema no dice nada, y su versión no es
    /// la del objeto.
    /// </summary>
    public async Task<Guid?> ReferencesAsync(ErasureBatch batch, CancellationToken ct)
    {
        var erased = data.Erased<ExternalSystemRecord>();
        var ids = await ErasureData.TakeAsync(
            data.Own<ExternalReferenceRecord>().Where(r => erased.Any(s => s.Id == r.ExternalSystemId)).Select(r => r.Id), batch, ct).ConfigureAwait(false);
        await data.Own<ExternalReferenceRecord>().Where(r => ids.Contains(r.Id)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        return ids.Count == 0 ? null : ids[^1];
    }

    /// <summary>La unidad de negocio de un socio nuevo que usaba el sistema deja de nombrarlo, y el socio sube de versión.</summary>
    public async Task<Guid?> SystemUsesAsync(ErasureBatch batch, CancellationToken ct)
    {
        var erased = data.Erased<ExternalSystemRecord>();
        var uses = data.Own<PartyBusinessUnitSystemRecord>().Where(u => erased.Any(s => s.Id == u.ExternalSystemId));
        var units = data.Own<PartyBusinessUnitRecord>().Where(a => uses.Any(u => u.AssignmentId == a.Id));
        var ids = await ErasureData.TakeAsync(data.Own<PartyRecord>().Where(p => units.Any(a => a.PartyId == p.Id)).Select(p => p.Id), batch, ct).ConfigureAwait(false);
        if (ids.Count == 0)
        {
            return null;
        }

        var theirs = data.Own<PartyBusinessUnitRecord>().Where(a => ids.Contains(a.PartyId));
        await data.TouchPartiesAsync(ids, ct).ConfigureAwait(false);
        await uses.Where(u => theirs.Any(a => a.Id == u.AssignmentId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        return ids[^1];
    }

    /// <summary>El sistema (D-106), con sus instancias y sus tipos. Una ubicación nueva conserva su código, que se lee con un sistema que el catálogo ya no tiene.</summary>
    public async Task<Guid?> SystemsAsync(ErasureBatch batch, CancellationToken ct)
    {
        var ids = await ErasureData.TakeAsync(data.Erased<ExternalSystemRecord>().Select(s => s.Id), batch, ct).ConfigureAwait(false);
        if (ids.Count == 0)
        {
            return null;
        }

        await data.Own<ExternalSystemInstanceRecord>().Where(i => ids.Contains(i.ExternalSystemId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.Own<ExternalSystemObjectTypeRecord>().Where(t => ids.Contains(t.ExternalSystemId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.Own<ExternalSystemRecord>().Where(s => ids.Contains(s.Id)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        return ids[^1];
    }

    /// <summary>Lo que el tenant decidió sobre direcciones que ya no existen (D-079).</summary>
    public async Task<Guid?> ReviewsAsync(ErasureBatch batch, CancellationToken ct)
    {
        var locations = data.Own<LocationRecord>();
        var sites = data.Own<EstablishmentRecord>();
        var reviews = data.Own<SuccessionAddressReviewRecord>().Where(r => !locations.Any(l => l.Id == r.OwnerId) && !sites.Any(e => e.Id == r.OwnerId));
        var ids = await ErasureData.TakeAsync(reviews.Select(r => r.OwnerId).Distinct(), batch, ct).ConfigureAwait(false);
        await reviews.Where(r => ids.Contains(r.OwnerId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        return ids.Count == 0 ? null : ids[^1];
    }
}

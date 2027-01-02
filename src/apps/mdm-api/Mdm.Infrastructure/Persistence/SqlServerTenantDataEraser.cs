using Doukast.Tenancy.Projection;
using Microsoft.EntityFrameworkCore;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Borra físicamente lo que MDM guarda de un tenant cuando SSM lo pide: sus
/// socios de negocio con sus lugares de llenado, sus unidades de negocio y sus relaciones, cuál de ellos es su empresa, sus ubicaciones, su catálogo de sistemas externos, sus servicios y lo que decidió sobre sus direcciones en una sucesión.
/// Es la única ruta de borrado físico del maestro, y corre en la transacción con que el consumidor guarda la proyección.
///
/// <para><b>Qué se borra.</b> Si el tenant se eliminó, todo. Si empieza de cero, los socios, las ubicaciones, los sistemas externos y los servicios creados hasta el instante
/// que da SSM, cada uno con todo lo suyo; los creados después se conservan, porque el mensaje puede llegar
/// cuando el tenant ya volvió a cargar datos.</para>
///
/// <para><b>Lo nuevo que dependía de algo borrado</b> se conserva y se desliga: así no se pierde un dato nuevo ni sobrevive uno que
/// el tenant pidió borrar. Sube su versión, para que una edición empezada antes choque por concurrencia.</para>
///
/// <para><b>Qué se conserva siempre.</b> Los asientos de <c>AuditEntries</c>: la pista de auditoría es de solo inserción
/// (ADR-0016) y no tiene claves foráneas, así que sobrevive a lo que describe. También la fila de la proyección, que es del
/// consumidor, y los datos de la plataforma (monedas, países, configuración regional, unidades de medida, unidades de negocio, tipos de relación y los demás catálogos de Party, de ubicaciones y de servicios), que no son de ningún tenant.</para>
///
/// <para><b>Sin filtro global.</b> El consumidor no tiene tenant de petición y el filtro no dejaría ver ninguna fila: cada
/// sentencia lo ignora de forma explícita y acota por el tenant recibido.</para>
/// </summary>
internal sealed class SqlServerTenantDataEraser(MdmDbContext dbContext) : ITenantDataEraser
{
    private static readonly string[] IgnoredFilters = [MdmDbContext.TenantFilter];

    public async Task EraseAsync(TenantErasure erasure, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(erasure);
        var changedServices = await ErasePartiesAsync(erasure, ct).ConfigureAwait(false);
        await EraseLocationsAsync(erasure, ct).ConfigureAwait(false);
        await EraseExternalSystemsAsync(erasure, ct).ConfigureAwait(false);
        await EraseServicesAsync(erasure, changedServices, ct).ConfigureAwait(false);

        // Lo que decidió sobre direcciones que ya no existen (D-079).
        await dbContext.SuccessionAddressReviews.IgnoreQueryFilters(IgnoredFilters)
            .Where(r => r.TenantId == erasure.TenantId
                && !dbContext.Locations.IgnoreQueryFilters(IgnoredFilters).Any(l => l.Id == r.OwnerId)
                && !dbContext.Establishments.IgnoreQueryFilters(IgnoredFilters).Any(e => e.Id == r.OwnerId))
            .ExecuteDeleteAsync(ct).ConfigureAwait(false);
    }

    /// <summary>
    /// Socios de negocio (D-074), con la misma regla: todos, o los creados hasta el instante que da SSM. El rol de uno que se
    /// conserva ante una empresa que se borra también se borra: dejarlo sin empresa lo ampliaría a todo el tenant. El vínculo con la
    /// empresa del tenant (D-080) sale antes que su socio; si el socio se conserva, el vínculo también. Una relación (D-114) sale si se borra
    /// uno de sus dos extremos: no existe con uno solo. Una referencia externa (D-118) sale con su socio, su sede o su rol, y la asociación
    /// de un servicio con una empresa (D-120), con la empresa. Devuelve los servicios que perdieron una.
    /// </summary>
    private async Task<List<Guid>> ErasePartiesAsync(TenantErasure erasure, CancellationToken ct)
    {
        var own = dbContext.Parties.IgnoreQueryFilters(IgnoredFilters).Where(p => p.TenantId == erasure.TenantId);
        var erased = erasure.CreatedUntil is { } until ? own.Where(p => p.CreatedAt <= until) : own;
        var roles = dbContext.PartyRoles.IgnoreQueryFilters(IgnoredFilters).Where(r => r.TenantId == erasure.TenantId);
        var orphanRoles = roles.Where(r => erased.Any(p => p.Id == r.CompanyPartyId) && !erased.Any(p => p.Id == r.PartyId));

        await dbContext.TenantCompanies.IgnoreQueryFilters(IgnoredFilters)
            .Where(c => erased.Any(p => p.Id == c.PartyId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.PartyRelationships.IgnoreQueryFilters(IgnoredFilters)
            .Where(r => erased.Any(p => p.Id == r.FromPartyId || p.Id == r.ToPartyId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.ExternalReferences.IgnoreQueryFilters(IgnoredFilters)
            .Where(x => erased.Any(p => p.Id == x.PartyId) || orphanRoles.Any(r => r.Id == x.PartyRoleId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        var changedServices = await EraseUsageAssignmentsAsync(
            dbContext.ServiceUsageAssignments.IgnoreQueryFilters(IgnoredFilters).Where(a => erased.Any(p => p.Id == a.PartyId)), ct).ConfigureAwait(false);
        await EraseAssignmentsAsync(
            dbContext.PartyBusinessUnits.IgnoreQueryFilters(IgnoredFilters)
                .Where(a => erased.Any(p => p.Id == a.PartyId) || orphanRoles.Any(r => r.Id == a.PartyRoleId)),
            ct).ConfigureAwait(false);
        await own.Where(p => orphanRoles.Any(r => r.PartyId == p.Id))
            .ExecuteUpdateAsync(setters => setters.SetProperty(p => p.Version, p => p.Version + 1), ct).ConfigureAwait(false);
        await roles.Where(r => erased.Any(p => p.Id == r.PartyId || p.Id == r.CompanyPartyId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.EstablishmentPurposes.IgnoreQueryFilters(IgnoredFilters)
            .Where(x => dbContext.Establishments.IgnoreQueryFilters(IgnoredFilters)
                .Any(e => e.Id == x.EstablishmentId && erased.Any(p => p.Id == e.PartyId)))
            .ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.FillingZones.IgnoreQueryFilters(IgnoredFilters)
            .Where(z => dbContext.FillingSites.IgnoreQueryFilters(IgnoredFilters)
                .Any(s => s.Id == z.FillingSiteId && erased.Any(p => p.Id == s.PartyId)))
            .ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await ErasePartsAsync(dbContext.FillingSites, erased, ct).ConfigureAwait(false);
        await ErasePartsAsync(dbContext.Establishments, erased, ct).ConfigureAwait(false);
        await ErasePartsAsync(dbContext.PartyClassifications, erased, ct).ConfigureAwait(false);
        await ErasePartsAsync(dbContext.PartyIdentifiers, erased, ct).ConfigureAwait(false);
        await erased.ExecuteDeleteAsync(ct).ConfigureAwait(false);
        return changedServices;
    }

    /// <summary>
    /// Asociaciones de los servicios (D-120). El servicio que se conserva sube su versión, sin evento en su historial: no lo hizo nadie.
    /// </summary>
    private async Task<List<Guid>> EraseUsageAssignmentsAsync(IQueryable<ServiceUsageAssignmentRecord> assignments, CancellationToken ct)
    {
        var changed = await assignments.Select(a => a.ServiceId).Distinct().ToListAsync(ct).ConfigureAwait(false);
        await dbContext.Services.IgnoreQueryFilters(IgnoredFilters).Where(s => assignments.Any(a => a.ServiceId == s.Id))
            .ExecuteUpdateAsync(setters => setters.SetProperty(s => s.Version, s => s.Version + 1), ct).ConfigureAwait(false);
        await assignments.ExecuteDeleteAsync(ct).ConfigureAwait(false);
        return changed;
    }

    /// <summary>Asignaciones de unidades de negocio (D-114), antes que el rol que las habilita.</summary>
    private async Task EraseAssignmentsAsync(IQueryable<PartyBusinessUnitRecord> assignments, CancellationToken ct)
    {
        await dbContext.PartyBusinessUnitSystems.IgnoreQueryFilters(IgnoredFilters)
            .Where(s => assignments.Any(a => a.Id == s.AssignmentId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await assignments.ExecuteDeleteAsync(ct).ConfigureAwait(false);
    }

    /// <summary>
    /// Ubicaciones (ADR-MDM-003), después de los socios y con la misma regla. Una sede nueva que usaba una que se borra se queda con su
    /// dirección como propia, un lugar de llenado nuevo deja de nombrarla, y una ubicación nueva que estaba dentro de otra que se borra queda suelta: no se pierde un dato nuevo ni
    /// sobrevive uno que el tenant pidió borrar. En todos los casos sube la versión.
    /// </summary>
    private async Task EraseLocationsAsync(TenantErasure erasure, CancellationToken ct)
    {
        var own = dbContext.Locations.IgnoreQueryFilters(IgnoredFilters).Where(l => l.TenantId == erasure.TenantId);
        var erased = own;
        List<Guid> detached = [];
        if (erasure.CreatedUntil is { } until)
        {
            erased = own.Where(l => l.CreatedAt <= until);
            detached = await own.Where(l => l.CreatedAt > until && erased.Any(parent => parent.Id == l.ParentLocationId))
                .Select(l => l.Id).ToListAsync(ct).ConfigureAwait(false);
            await DetachSitesAsync(erasure.TenantId, erased, ct).ConfigureAwait(false);
            await own.Where(l => l.CreatedAt > until && erased.Any(parent => parent.Id == l.ParentLocationId))
                .ExecuteUpdateAsync(
                    setters => setters.SetProperty(l => l.ParentLocationId, (Guid?)null).SetProperty(l => l.Version, l => l.Version + 1), ct)
                .ConfigureAwait(false);
        }

        var removed = await erased.Select(l => l.Id).ToListAsync(ct).ConfigureAwait(false);
        await dbContext.LocationIdentifiers.IgnoreQueryFilters(IgnoredFilters)
            .Where(i => erased.Any(l => l.Id == i.LocationId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await erased.ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await AnnounceAsync(erasure.TenantId, (removed, detached), ct).ConfigureAwait(false);
    }

    /// <summary>
    /// Avisa a quien mantiene una copia (D-077): estas sentencias no pasan por el guardado del contexto. Lo que el outbox guardaba de las
    /// ubicaciones borradas también se borra, y en su lugar queda un mensaje sin cuerpo, con el que Kafka quita su clave.
    /// </summary>
    private async Task AnnounceAsync(Guid tenantId, (List<Guid> Removed, List<Guid> Detached) changes, CancellationToken ct)
    {
        var now = OutboxCapture.Now();
        await ForgetAsync(OutboxStreams.Location, changes.Removed, ct).ConfigureAwait(false);
        dbContext.OutboxMessages.AddRange(changes.Removed.Select(id => StateEvents.LocationRemoved(tenantId, id, now)));
        foreach (var chunk in changes.Detached.Chunk(1000))
        {
            var rows = await dbContext.Locations.IgnoreQueryFilters(IgnoredFilters).AsNoTracking()
                .Where(l => chunk.Contains(l.Id)).Include(l => l.Identifiers).ToListAsync(ct).ConfigureAwait(false);
            dbContext.OutboxMessages.AddRange(rows.Select(l => StateEvents.Of(l, now)));
        }

        // Dentro de la transacción del consumidor, que ya guardó la proyección.
        await dbContext.SaveChangesAsync(ct).ConfigureAwait(false);
    }

    /// <summary>Lo mismo con los servicios: los borrados desaparecen de la copia y los que perdieron una empresa llegan sin ella.</summary>
    private async Task AnnounceServicesAsync(Guid tenantId, (List<Guid> Removed, List<Guid> Changed) changes, CancellationToken ct)
    {
        var now = OutboxCapture.Now();
        await ForgetAsync(OutboxStreams.Service, changes.Removed, ct).ConfigureAwait(false);
        dbContext.OutboxMessages.AddRange(changes.Removed.Select(id => StateEvents.ServiceRemoved(tenantId, id, now)));
        foreach (var chunk in changes.Changed.Except(changes.Removed).Chunk(1000))
        {
            var rows = await ServiceQueries.WithParts(dbContext.Services.IgnoreQueryFilters(IgnoredFilters)).AsNoTracking()
                .Where(s => chunk.Contains(s.Id)).ToListAsync(ct).ConfigureAwait(false);
            dbContext.OutboxMessages.AddRange(rows.Select(s => StateEvents.Of(s, now)));
        }

        await dbContext.SaveChangesAsync(ct).ConfigureAwait(false);
    }

    /// <summary>Quita del outbox lo que guardaba de lo borrado, publicado o no.</summary>
    private async Task ForgetAsync(string stream, List<Guid> removed, CancellationToken ct)
    {
        foreach (var chunk in removed.Chunk(1000))
        {
            var keys = chunk.Select(id => id.ToString()).ToArray();
            await dbContext.OutboxMessages.IgnoreQueryFilters(IgnoredFilters)
                .Where(m => m.Stream == stream && keys.Contains(m.Key)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        }
    }

    /// <summary>
    /// El catálogo de sistemas externos (D-106), con la misma regla. Una ubicación nueva conserva su código aunque su sistema se borre: el
    /// código es de la ubicación y se lee con un sistema que el catálogo ya no tiene. La unidad de negocio de un socio nuevo que lo usaba deja de
    /// nombrarlo, y la versión del socio sube. Una referencia externa a ese sistema (D-118) sale con él, aunque su objeto sea nuevo: sin sistema no
    /// dice nada, y su versión no es la del objeto.
    /// </summary>
    private async Task EraseExternalSystemsAsync(TenantErasure erasure, CancellationToken ct)
    {
        var own = dbContext.ExternalSystems.IgnoreQueryFilters(IgnoredFilters).Where(s => s.TenantId == erasure.TenantId);
        var erased = erasure.CreatedUntil is { } until ? own.Where(s => s.CreatedAt <= until) : own;
        var uses = dbContext.PartyBusinessUnitSystems.IgnoreQueryFilters(IgnoredFilters).Where(u => erased.Any(s => s.Id == u.ExternalSystemId));
        var assignments = dbContext.PartyBusinessUnits.IgnoreQueryFilters(IgnoredFilters).Where(a => uses.Any(u => u.AssignmentId == a.Id));
        await dbContext.Parties.IgnoreQueryFilters(IgnoredFilters).Where(p => assignments.Any(a => a.PartyId == p.Id))
            .ExecuteUpdateAsync(setters => setters.SetProperty(p => p.Version, p => p.Version + 1), ct).ConfigureAwait(false);
        await uses.ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.ExternalReferences.IgnoreQueryFilters(IgnoredFilters)
            .Where(r => erased.Any(s => s.Id == r.ExternalSystemId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.ExternalSystemInstances.IgnoreQueryFilters(IgnoredFilters)
            .Where(i => erased.Any(s => s.Id == i.ExternalSystemId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.ExternalSystemObjectTypes.IgnoreQueryFilters(IgnoredFilters)
            .Where(t => erased.Any(s => s.Id == t.ExternalSystemId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await erased.ExecuteDeleteAsync(ct).ConfigureAwait(false);
    }

    /// <summary>Los servicios (D-111), con la misma regla, cada uno con sus usos, sus tratamientos, sus asociaciones y su historial, que es parte de él, y sus referencias externas. Avisa también de los que siguen y perdieron una empresa.</summary>
    private async Task EraseServicesAsync(TenantErasure erasure, List<Guid> changed, CancellationToken ct)
    {
        var own = dbContext.Services.IgnoreQueryFilters(IgnoredFilters).Where(s => s.TenantId == erasure.TenantId);
        var erased = erasure.CreatedUntil is { } until ? own.Where(s => s.CreatedAt <= until) : own;
        var removed = await erased.Select(s => s.Id).ToListAsync(ct).ConfigureAwait(false);
        await dbContext.ExternalReferences.IgnoreQueryFilters(IgnoredFilters)
            .Where(r => erased.Any(s => s.Id == r.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.ServiceHistory.IgnoreQueryFilters(IgnoredFilters)
            .Where(h => erased.Any(s => s.Id == h.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.ServiceUsageAssignments.IgnoreQueryFilters(IgnoredFilters)
            .Where(a => erased.Any(s => s.Id == a.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.ServiceTaxTreatments.IgnoreQueryFilters(IgnoredFilters)
            .Where(t => erased.Any(s => s.Id == t.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.ServiceUsages.IgnoreQueryFilters(IgnoredFilters)
            .Where(u => erased.Any(s => s.Id == u.ServiceId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await erased.ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await AnnounceServicesAsync(erasure.TenantId, (removed, changed), ct).ConfigureAwait(false);
    }

    private async Task DetachSitesAsync(Guid tenantId, IQueryable<LocationRecord> erased, CancellationToken ct)
    {
        var sites = dbContext.Establishments.IgnoreQueryFilters(IgnoredFilters).Where(e => e.TenantId == tenantId && erased.Any(l => l.Id == e.LocationId));
        var fillingSites = dbContext.FillingSites.IgnoreQueryFilters(IgnoredFilters).Where(s => s.TenantId == tenantId && erased.Any(l => l.Id == s.LocationId));
        await dbContext.Parties.IgnoreQueryFilters(IgnoredFilters).Where(p => sites.Any(e => e.PartyId == p.Id) || fillingSites.Any(s => s.PartyId == p.Id))
            .ExecuteUpdateAsync(setters => setters.SetProperty(p => p.Version, p => p.Version + 1), ct).ConfigureAwait(false);
        await fillingSites.ExecuteUpdateAsync(setters => setters.SetProperty(s => s.LocationId, (Guid?)null), ct).ConfigureAwait(false);
        // Una sola sentencia: SQL Server lee la ubicación anterior en todas las columnas y comprueba CK_Establishments_Location al final.
        await sites.ExecuteUpdateAsync(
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
            ct).ConfigureAwait(false);
    }

    private static Task ErasePartsAsync<TPart>(IQueryable<TPart> parts, IQueryable<PartyRecord> erased, CancellationToken ct)
        where TPart : PartyPartRecord =>
        parts.IgnoreQueryFilters(IgnoredFilters).Where(x => erased.Any(p => p.Id == x.PartyId)).ExecuteDeleteAsync(ct);
}

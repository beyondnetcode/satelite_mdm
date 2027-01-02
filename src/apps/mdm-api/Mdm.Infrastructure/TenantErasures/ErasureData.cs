using Doukast.Tenancy.Projection;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>Un lote: los <see cref="Size"/> primeros identificadores por encima de <see cref="After"/>.</summary>
internal readonly record struct ErasureBatch(Guid After, int Size);

/// <summary>
/// Lo que se borra y lo que se conserva de un tenant: todo lo suyo, o lo creado hasta el instante que dio SSM. Un proceso de fondo no tiene tenant de
/// petición, y el filtro no dejaría ver ninguna fila: cada consulta lo ignora de forma explícita y acota por el tenant recibido.
/// </summary>
internal sealed class ErasureData(MdmDbContext dbContext, TenantErasure erasure)
{
    private static readonly string[] IgnoredFilters = [MdmDbContext.TenantFilter];

    /// <summary>¿Puede haber algo que se conserve?</summary>
    public bool KeepsSome => erasure.CreatedUntil is not null;

    public IQueryable<T> Own<T>()
        where T : class, ITenantOwnedRecord => dbContext.Set<T>().IgnoreQueryFilters(IgnoredFilters).Where(x => x.TenantId == erasure.TenantId);

    public IQueryable<T> Erased<T>()
        where T : AuditedRecord, ITenantOwnedRecord => erasure.CreatedUntil is { } until ? Own<T>().Where(x => x.CreatedAt <= until) : Own<T>();

    public IQueryable<T> Kept<T>()
        where T : AuditedRecord, ITenantOwnedRecord => Own<T>().Where(x => x.CreatedAt > erasure.CreatedUntil);

    /// <summary>Los identificadores del lote, en el orden de SQL Server: el último es por dónde sigue el siguiente.</summary>
    public static Task<List<Guid>> TakeAsync(IQueryable<Guid> ids, ErasureBatch batch, CancellationToken ct)
    {
        var (after, size) = batch;
        return ids.Where(id => id.CompareTo(after) > 0).OrderBy(id => id).Take(size).ToListAsync(ct);
    }

    /// <summary>El socio que se conserva sube de versión: una edición empezada antes choca por concurrencia.</summary>
    public Task TouchPartiesAsync(List<Guid> ids, CancellationToken ct) => Own<PartyRecord>().Where(p => ids.Contains(p.Id))
        .ExecuteUpdateAsync(setters => setters.SetProperty(p => p.Version, p => p.Version + 1), ct);

    /// <summary>Asignaciones de unidades de negocio (D-114), con los sistemas que usan.</summary>
    public async Task EraseUnitsAsync(IQueryable<PartyBusinessUnitRecord> units, CancellationToken ct)
    {
        await Own<PartyBusinessUnitSystemRecord>().Where(s => units.Any(a => a.Id == s.AssignmentId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await units.ExecuteDeleteAsync(ct).ConfigureAwait(false);
    }

    /// <summary>
    /// Avisa de las ubicaciones o los servicios borrados (D-077): estas sentencias no pasan por el guardado del contexto. Lo que el outbox guardaba de
    /// ellos también se borra, publicado o no, y en su lugar queda un mensaje sin cuerpo, con el que Kafka quita su clave.
    /// </summary>
    public async Task AnnounceRemovedAsync(string stream, List<Guid> ids, CancellationToken ct)
    {
        var keys = ids.ConvertAll(id => id.ToString());
        await dbContext.OutboxMessages.IgnoreQueryFilters(IgnoredFilters)
            .Where(m => m.Stream == stream && keys.Contains(m.Key)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        var now = OutboxCapture.Now();
        dbContext.OutboxMessages.AddRange(ids.Select(id => stream == OutboxStreams.Location
            ? StateEvents.LocationRemoved(erasure.TenantId, id, now)
            : StateEvents.ServiceRemoved(erasure.TenantId, id, now)));
        await dbContext.SaveChangesAsync(ct).ConfigureAwait(false);
    }

    /// <summary>El estado nuevo de las ubicaciones que siguen y perdieron algo.</summary>
    public async Task AnnounceLocationsAsync(List<Guid> ids, CancellationToken ct)
    {
        var rows = await Own<LocationRecord>().AsNoTracking().Where(l => ids.Contains(l.Id)).Include(l => l.Identifiers).ToListAsync(ct).ConfigureAwait(false);
        var now = OutboxCapture.Now();
        dbContext.OutboxMessages.AddRange(rows.Select(l => StateEvents.Of(l, now)));
        await dbContext.SaveChangesAsync(ct).ConfigureAwait(false);
    }

    /// <summary>El estado nuevo de los servicios que siguen y perdieron una empresa.</summary>
    public async Task AnnounceServicesAsync(List<Guid> ids, CancellationToken ct)
    {
        var rows = await ServiceQueries.WithParts(Own<ServiceRecord>()).AsNoTracking().Where(s => ids.Contains(s.Id)).ToListAsync(ct).ConfigureAwait(false);
        var now = OutboxCapture.Now();
        dbContext.OutboxMessages.AddRange(rows.Select(s => StateEvents.Of(s, now)));
        await dbContext.SaveChangesAsync(ct).ConfigureAwait(false);
    }
}

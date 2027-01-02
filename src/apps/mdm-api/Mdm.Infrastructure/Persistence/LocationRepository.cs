using Mdm.Application.Common.Exceptions;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Repositorio de ubicaciones. Lee rastreado, escribe por diferencias y confirma con la unidad de trabajo del alcance. El tenant lo
/// aplica el filtro global: la ubicación de otro no existe aquí.
/// </summary>
internal sealed class LocationRepository(MdmDbContext dbContext) : ILocationRepository
{
    private const byte ActiveCountry = 1;

    public async Task<Location?> GetAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var row = await FindAsync(id, cancellationToken).ConfigureAwait(false);
        return row is null ? null : LocationRecordMapper.ToLocation(row);
    }

    public async Task<LocationCatalogs> GetCatalogsAsync(CancellationToken cancellationToken = default)
    {
        var types = await dbContext.LocationTypes.AsNoTracking().Where(t => t.IsActive).Select(t => t.Code).ToListAsync(cancellationToken).ConfigureAwait(false);
        var countries = await dbContext.Countries.AsNoTracking()
            .Where(c => c.StatusId == ActiveCountry).Select(c => c.Alpha2).ToListAsync(cancellationToken).ConfigureAwait(false);
        var sources = await dbContext.SourceLicenses.AsNoTracking().Where(s => s.PermitsStorage).Select(s => s.Code).ToListAsync(cancellationToken).ConfigureAwait(false);
        return new LocationCatalogs(types.ToHashSet(), countries.ToHashSet()) { StorableSources = sources.ToHashSet() };
    }

    public Task<bool> CodeExistsAsync(Code code, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(code);
        var value = code.GetValue();
        return dbContext.Locations.AsNoTracking().AnyAsync(l => l.Code == value, cancellationToken);
    }

    public async Task<IAsyncDisposable> LockIdentifiersAsync(CancellationToken cancellationToken = default) =>
        await SessionLock.WaitAsync(dbContext, SessionLock.LocationIdentifiersOf(dbContext.CurrentTenantId), cancellationToken).ConfigureAwait(false);

    public Task<bool> IdentifierExistsAsync(LocationIdentifierKey key, Validity validity, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(key);
        var (from, to) = validity;
        return dbContext.LocationIdentifiers.AsNoTracking().AnyAsync(
            i => i.Scheme == key.Scheme && i.Value == key.Value && i.ExternalSystemId == key.ExternalSystemId
                && (i.ValidTo == null || i.ValidTo >= from) && (to == null || i.ValidFrom <= to),
            cancellationToken);
    }

    public Task<ExternalSystemState?> FindExternalSystemAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var active = (byte)ExternalSystemStatus.Active.Id;
        return dbContext.ExternalSystems.AsNoTracking().Where(s => s.Id == id)
            .Select(s => new ExternalSystemState(s.StatusId == active, s.AcceptsReferences)).FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Guid>> ChainOfAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var chain = new List<Guid>();
        Guid? next = id;
        // Son pocos niveles: un almacén dentro de un patio. Si dos cambios a la vez cerraran un ciclo, el recorrido se detiene en él.
        while (next is { } current && !chain.Contains(current))
        {
            var row = await dbContext.Locations.AsNoTracking()
                .Where(l => l.Id == current).Select(l => new { l.ParentLocationId }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            if (row is null)
            {
                break;
            }

            chain.Add(current);
            next = row.ParentLocationId;
        }

        return chain;
    }

    public Task AddAsync(Location location, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(location);
        cancellationToken.ThrowIfCancellationRequested();
        // El tenant forma parte de las claves: se fija antes de que EF empiece a rastrear la fila.
        var row = new LocationRecord { Id = location.LocationId, TenantId = dbContext.CurrentTenantId };
        LocationRecordMapper.Apply(location, row);
        dbContext.Locations.Add(row);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(Location location, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(location);
        var row = await FindAsync(location.LocationId, cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("La ubicación ya no existe en el maestro.");
        LocationRecordMapper.Apply(location, row);
        dbContext.Entry(row).Property(l => l.Version).OriginalValue = location.PersistedVersion;
    }

    private async Task<LocationRecord?> FindAsync(Guid id, CancellationToken ct) =>
        dbContext.Locations.Local.FirstOrDefault(l => l.Id == id)
        ?? await dbContext.Locations.Include(l => l.Identifiers).FirstOrDefaultAsync(l => l.Id == id, ct).ConfigureAwait(false);
}

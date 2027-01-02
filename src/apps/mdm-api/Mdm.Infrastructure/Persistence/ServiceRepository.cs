using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Services;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Repositorio del agregado Service. Lee rastreado, escribe por diferencias, añade al historial lo que pasó y confirma con la unidad de trabajo del
/// alcance. El tenant lo aplica el filtro global: el servicio de otro no existe aquí.
/// </summary>
internal sealed class ServiceRepository(MdmDbContext dbContext) : IServiceRepository
{
    public async Task<Service?> GetAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var record = await FindAsync(id, cancellationToken).ConfigureAwait(false);
        return record is null ? null : ServiceRecordMapper.ToService(record, await ServiceQueries.DraftEditorsAsync(dbContext, record, cancellationToken).ConfigureAwait(false));
    }

    public async Task<IAsyncDisposable> HoldCatalogsAsync(CancellationToken cancellationToken = default) =>
        await SessionLock.WaitSharedAsync(dbContext, SessionLock.ServiceCatalogs, cancellationToken).ConfigureAwait(false);

    public async Task<ServiceCatalogs> GetCatalogsAsync(CancellationToken cancellationToken = default) => new()
    {
        Categories = await dbContext.ServiceCategories.AsNoTracking()
            .ToDictionaryAsync(c => c.Code, c => c.IsActive, StringComparer.Ordinal, cancellationToken).ConfigureAwait(false),
        Units = await dbContext.UnitsOfMeasure.AsNoTracking()
            .ToDictionaryAsync(u => u.Code, u => u.IsActive, StringComparer.Ordinal, cancellationToken).ConfigureAwait(false),
        Profiles = await dbContext.AdditionalDataProfiles.AsNoTracking()
            .ToDictionaryAsync(p => p.Code, p => p.IsActive, StringComparer.Ordinal, cancellationToken).ConfigureAwait(false),
        RoleTypes = await dbContext.PartyRoleTypes.AsNoTracking()
            .ToDictionaryAsync(r => r.Code, r => r.IsActive, StringComparer.Ordinal, cancellationToken).ConfigureAwait(false),
        Affectations = await CodesAsync(dbContext.TaxAffectationTypes, cancellationToken).ConfigureAwait(false),
        Detractions = await CodesAsync(dbContext.DetractionCodes, cancellationToken).ConfigureAwait(false),
    };

    public async Task<CompanyUnitFacts> GetCompanyUnitAsync(
        CompanyUnit target, (DateOnly On, DateOnly Today) when, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(target);
        // Rastreada: la asociación que se guarde la encuentra como su empresa.
        var row = await PartyQueries.WithAssignments(dbContext.Parties).FirstOrDefaultAsync(p => p.Id == target.PartyId, cancellationToken).ConfigureAwait(false);
        var unit = await dbContext.BusinessUnits.AsNoTracking().Where(u => u.Code == target.BusinessUnitCode)
            .Select(u => (bool?)u.IsActive).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return new CompanyUnitFacts(
            row is not null, unit, row is not null && PartyRecordMapper.ToParty(row).Operates(target.BusinessUnitCode, when.On, when.Today));
    }

    public Task<bool> CodeExistsAsync(ServiceCode code, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(code);
        var value = code.GetValue();
        return dbContext.Services.AsNoTracking().AnyAsync(s => s.Code == value, cancellationToken);
    }

    public Task AddAsync(Service service, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(service);
        cancellationToken.ThrowIfCancellationRequested();
        // El tenant forma parte de las claves foráneas de sus partes: se fija antes de que EF empiece a rastrear la fila.
        var record = new ServiceRecord { Id = service.ServiceId, TenantId = dbContext.CurrentTenantId };
        ServiceRecordMapper.Apply(service, record);
        dbContext.Services.Add(record);
        Append(service, record);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(Service service, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(service);
        var record = await FindAsync(service.ServiceId, cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("El servicio ya no existe en el maestro.");
        DeleteRemovedParts(service, record);
        ServiceRecordMapper.Apply(service, record);
        dbContext.Entry(record).Property(s => s.Version).OriginalValue = service.PersistedVersion;
        Append(service, record);
    }

    /// <summary>Lo que el agregado ya no tiene. Las claves foráneas no borran en cascada: cada fila se borra aquí, los tratamientos y las asociaciones antes que su uso.</summary>
    private void DeleteRemovedParts(Service service, ServiceRecord record)
    {
        var kept = service.Usages.ToDictionary(u => (byte)u.Kind.Id);
        var usages = record.Usages.Where(u => !kept.ContainsKey(u.KindId)).ToList();
        var treatments = record.Usages.SelectMany(u => u.TaxTreatments)
            .Where(t => kept.GetValueOrDefault(t.KindId)?.FindTreatment(t.Id) is null).ToList();
        dbContext.ServiceTaxTreatments.RemoveRange(treatments);
        dbContext.ServiceUsageAssignments.RemoveRange(usages.SelectMany(u => u.Assignments));
        dbContext.ServiceUsages.RemoveRange(usages);
    }

    private void Append(Service service, ServiceRecord record) =>
        dbContext.ServiceHistory.AddRange(service.Events.Select(e => ServiceRecordMapper.ToHistory(e, record)));

    private static async Task<Dictionary<string, TaxCode>> CodesAsync<T>(IQueryable<T> catalog, CancellationToken ct)
        where T : TaxCatalogRecord =>
        await catalog.AsNoTracking()
            .ToDictionaryAsync(c => c.Code, c => new TaxCode(c.CountryCode, c.IsActive), StringComparer.Ordinal, ct)
            .ConfigureAwait(false);

    private async Task<ServiceRecord?> FindAsync(Guid id, CancellationToken ct) =>
        dbContext.Services.Local.FirstOrDefault(s => s.Id == id)
        ?? await ServiceQueries.WithParts(dbContext.Services).FirstOrDefaultAsync(s => s.Id == id, ct).ConfigureAwait(false);
}

internal static class ServiceQueries
{
    /// <summary>El servicio con sus usos, tratamientos y asociaciones, una consulta por colección para no multiplicar filas.</summary>
    public static IQueryable<ServiceRecord> WithParts(IQueryable<ServiceRecord> services) =>
        services.Include(s => s.Usages).ThenInclude(u => u.TaxTreatments)
            .Include(s => s.Usages).ThenInclude(u => u.Assignments).ThenInclude(a => a.Party)
            .AsSplitQuery();

    /// <summary>
    /// Quién, aparte de quien lo creó, cambió el borrador, en orden. Solo se necesita con una solicitud por decidir, y entonces todo su historial es
    /// de antes de activarse. Se lee después del servicio: si alguien lo cambió en medio, la versión ya no coincide. Se comparan aquí y no en la base,
    /// que no distingue mayúsculas: dos portadores que solo se diferencian en eso son dos.
    /// </summary>
    public static async Task<IReadOnlyList<string>> DraftEditorsAsync(MdmDbContext db, ServiceRecord service, CancellationToken ct)
    {
        if (service.ActivationPendingBy is null)
        {
            return [];
        }

        var actors = await db.ServiceHistory.AsNoTracking()
            .Where(h => h.ServiceId == service.Id && !ServiceEventTypes.NotEdits.Contains(h.EventType))
            .OrderBy(h => h.Version).Select(h => h.Actor)
            .ToListAsync(ct).ConfigureAwait(false);
        return [.. actors.Distinct(StringComparer.Ordinal).Where(a => a != service.CreatedBy)];
    }
}

using System.Linq.Expressions;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.ExternalReferences;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de referencias externas. El tenant lo aplica el filtro global: el objeto o el sistema de otro no existen aquí.</summary>
internal sealed class ExternalReferenceRepository(MdmDbContext dbContext) : IExternalReferenceRepository
{
    private static readonly byte[] ClosedParties = [(byte)PartyStatus.Archived.Id, (byte)PartyStatus.Merged.Id];
    private static readonly byte[] ClosedServices = [(byte)ServiceStatus.Discontinued.Id, (byte)ServiceStatus.Discarded.Id];

    public async Task<ExternalReference?> GetAsync(Guid id, Guid? serviceId, CancellationToken cancellationToken = default)
    {
        var row = await dbContext.ExternalReferences.FirstOrDefaultAsync(r => r.Id == id && r.ServiceId == serviceId, cancellationToken).ConfigureAwait(false);
        if (row is null)
        {
            return null;
        }

        var code = await dbContext.ExternalSystems.Where(s => s.Id == row.ExternalSystemId).Select(s => s.Code).FirstAsync(cancellationToken).ConfigureAwait(false);
        var key = new ExternalKey(code, row.SystemInstance, row.ExternalObjectType, row.ExternalKey);
        var target = new ReferenceTarget((ExternalObjectKinds)row.ObjectKind, ObjectIdOf(row));
        return ExternalReference.Load(new ExternalReferenceSnapshot(row.Id, key, target, StatusOf(row))
        {
            PartyId = row.PartyId,
            Audit = AuditMapper.ToProps(row),
            Version = row.Version,
        });
    }

    public async Task<ReferenceFacts> GetFactsAsync(ExternalKey key, ReferenceTarget target, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(target);
        var system = await dbContext.ExternalSystems.AsNoTracking().Include(s => s.Instances).Include(s => s.ObjectTypes).AsSplitQuery()
            .FirstOrDefaultAsync(s => s.Code == key.SystemCode, cancellationToken).ConfigureAwait(false);
        var isTaken = system is not null && await dbContext.ExternalReferences
            .AnyAsync(
                r => r.ExternalSystemId == system.Id && r.SystemInstance == key.SystemInstance && r.ExternalObjectType == key.ObjectType && r.ExternalKey == key.Key,
                cancellationToken)
            .ConfigureAwait(false);
        return new ReferenceFacts(
            system is null ? null : ExternalSystemRecordMapper.ToExternalSystem(system),
            await TargetOf(target).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false),
            isTaken);
    }

    public async Task AddAsync(ExternalReference reference, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(reference);
        var (key, target) = (reference.Key, reference.Target);
        var row = new ExternalReferenceRecord
        {
            Id = reference.ReferenceId,
            TenantId = dbContext.CurrentTenantId,
            ExternalSystemId = await dbContext.ExternalSystems.Where(s => s.Code == key.SystemCode).Select(s => s.Id).FirstAsync(cancellationToken).ConfigureAwait(false),
            SystemInstance = key.SystemInstance,
            ExternalObjectType = key.ObjectType,
            ExternalKey = key.Key,
            ObjectKind = (byte)target.Kind,
            PartyId = reference.PartyId,
            EstablishmentId = target.Kind == ExternalObjectKinds.Establishment ? target.Id : null,
            PartyRoleId = target.Kind == ExternalObjectKinds.PartyRole ? target.Id : null,
            ServiceId = target.Kind == ExternalObjectKinds.Service ? target.Id : null,
        };
        Apply(reference, row);
        dbContext.ExternalReferences.Add(row);
    }

    public async Task UpdateAsync(ExternalReference reference, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(reference);
        var row = await dbContext.ExternalReferences.FirstOrDefaultAsync(r => r.Id == reference.ReferenceId, cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("La referencia externa ya no existe en el maestro.");
        Apply(reference, row);
        dbContext.Entry(row).Property(r => r.Version).OriginalValue = reference.PersistedVersion;
    }

    internal static SyncStatus StatusOf(ExternalReferenceRecord row) => SyncStatus.GetAll<SyncStatus>().First(s => s.Id == row.StatusId);

    internal static Guid ObjectIdOf(ExternalReferenceRecord row) =>
        row.EstablishmentId ?? row.PartyRoleId ?? row.ServiceId ?? row.PartyId ?? throw new InvalidOperationException("La referencia externa no apunta a nada.");

    private static void Apply(ExternalReference reference, ExternalReferenceRecord row)
    {
        row.StatusId = (byte)reference.Status.Id;
        row.Version = reference.Version;
        AuditMapper.Apply(reference.Audit.GetValue(), row);
    }

    /// <summary>Una sede o un rol dejan de admitir referencias cuando se cierran y también con su socio.</summary>
    private IQueryable<TargetState?> TargetOf(ReferenceTarget target) => target.Kind switch
    {
        ExternalObjectKinds.Party => dbContext.Parties.Where(p => p.Id == target.Id)
            .Select(p => new TargetState(p.Id, !ClosedParties.Contains(p.StatusId))),
        ExternalObjectKinds.Establishment => dbContext.Establishments.Where(e => e.Id == target.Id)
            .Select(e => new TargetState(e.PartyId, !e.IsClosed && !dbContext.Parties.Any(p => p.Id == e.PartyId && ClosedParties.Contains(p.StatusId)))),
        ExternalObjectKinds.PartyRole => dbContext.PartyRoles.Where(r => r.Id == target.Id)
            .Select(r => new TargetState(
                r.PartyId, r.StatusId != PartyRoleStatus.Terminated.Id && !dbContext.Parties.Any(p => p.Id == r.PartyId && ClosedParties.Contains(p.StatusId)))),
        _ => dbContext.Services.Where(s => s.Id == target.Id).Select(s => new TargetState(null, !ClosedServices.Contains(s.StatusId))),
    };
}

/// <summary>Lectura de las referencias (X-01, X-03 y S-22), sin rastreo. El tenant lo aplica el filtro global del contexto.</summary>
internal sealed class ExternalReferenceReadStore(MdmDbContext dbContext) : IExternalReferenceReadStore
{
    /// <summary>Las de un servicio no están: piden otro permiso.</summary>
    private IQueryable<ExternalReferenceRecord> OfParties => dbContext.ExternalReferences.AsNoTracking().Where(r => r.ServiceId == null);

    public async Task<ExternalReferenceDto?> GetAsync(Guid id, CancellationToken ct)
    {
        var row = await OfParties.FirstOrDefaultAsync(r => r.Id == id, ct).ConfigureAwait(false);
        return row is null ? null : (await DescribeAsync([row], ToDto, ct).ConfigureAwait(false))[0];
    }

    public async Task<ReferenceRows> ListAsync(ReferenceFilter filter, ReferenceWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(window);
        var query = ByObject(filter).Concat(ByKey(filter)).OfType<Expression<Func<ExternalReferenceRecord, bool>>>()
            .Aggregate(OfParties, (filtered, condition) => filtered.Where(condition));
        int? total = window.WithTotal ? await query.CountAsync(ct).ConfigureAwait(false) : null;
        if (window.After is { } after)
        {
            query = query.Where(KeysetPaging.Beyond<ExternalReferenceRecord, DateTimeOffset>(r => r.CreatedAt, (after.Key, after.Id), descending: false));
        }

        var rows = await query.OrderBy(r => r.CreatedAt).ThenBy(r => r.Id).Skip(window.Skip).Take(window.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(window.Take).ToList();
        var last = rows.Count > window.Take ? new ReferencePosition(PartySortKeys.Of(page[^1].CreatedAt), page[^1].Id) : null;
        return new ReferenceRows(await DescribeAsync(page, ToDto, ct).ConfigureAwait(false), last, total);
    }

    public async Task<IReadOnlyList<ServiceReferenceDto>?> ListOfServiceAsync(Guid serviceId, CancellationToken ct)
    {
        if (!await dbContext.Services.AnyAsync(s => s.Id == serviceId, ct).ConfigureAwait(false))
        {
            return null;
        }

        var rows = await dbContext.ExternalReferences.AsNoTracking().Where(r => r.ServiceId == serviceId)
            .OrderBy(r => r.CreatedAt).ThenBy(r => r.Id).ToListAsync(ct).ConfigureAwait(false);
        return await DescribeAsync(rows, ToServiceDto, ct).ConfigureAwait(false);
    }

    private static Expression<Func<ExternalReferenceRecord, bool>>?[] ByObject(ReferenceFilter f) =>
    [
        f.PartyId is { } party ? r => r.PartyId == party : null,
        f.ObjectKind is { } kind ? r => r.ObjectKind == (byte)kind : null,
        f.ObjectId is { } id ? r => (r.EstablishmentId ?? r.PartyRoleId ?? r.PartyId) == id : null,
        f.Status is { } status ? r => r.StatusId == (byte)status.Id : null,
    ];

    private Expression<Func<ExternalReferenceRecord, bool>>?[] ByKey(ReferenceFilter f) =>
    [
        f.SystemCode is { } system ? r => dbContext.ExternalSystems.Any(s => s.Id == r.ExternalSystemId && s.Code == system) : null,
        f.SystemInstance is { } instance ? r => r.SystemInstance == instance : null,
        f.ExternalObjectType is { } type ? r => r.ExternalObjectType == type : null,
        f.ExternalKey is { } key ? r => r.ExternalKey == key : null,
        // La instancia y el tipo que se guardaron siguen en el catálogo: solo deja de casar la que no tiene instancia si el sistema declara alguna.
        f.Reconciled is { } reconciled
            ? r => (r.SystemInstance != null || !dbContext.ExternalSystemInstances.Any(i => i.ExternalSystemId == r.ExternalSystemId)) == reconciled
            : null,
    ];

    private async Task<IReadOnlyList<TDto>> DescribeAsync<TDto>(
        List<ExternalReferenceRecord> rows, Func<ExternalReferenceRecord, SystemView, TDto> describe, CancellationToken ct)
    {
        var ids = rows.Select(r => r.ExternalSystemId).Distinct().ToArray();
        var systems = ids.Length == 0
            ? []
            : await dbContext.ExternalSystems.AsNoTracking().Where(s => ids.Contains(s.Id))
                .Select(s => new { s.Id, View = new SystemView(s.Code, dbContext.ExternalSystemInstances.Any(i => i.ExternalSystemId == s.Id)) })
                .ToDictionaryAsync(s => s.Id, s => s.View, ct).ConfigureAwait(false);
        return [.. rows.Select(r => describe(r, systems[r.ExternalSystemId]))];
    }

    private static ServiceReferenceDto ToServiceDto(ExternalReferenceRecord r, SystemView system) =>
        new(r.Id, system.Code, r.SystemInstance, r.ExternalObjectType, r.ExternalKey)
        {
            MdmObjectType = ExternalObjectKindNames.Of((ExternalObjectKinds)r.ObjectKind)[0],
            MdmObjectId = ExternalReferenceRepository.ObjectIdOf(r),
            SyncStatus = ExternalReferenceRepository.StatusOf(r).Name,
            LastSyncedVersion = r.LastSyncedVersion,
            Reconciled = r.SystemInstance is not null || !system.HasInstances,
            Version = r.Version,
            CreatedAt = r.CreatedAt,
            CreatedBy = r.CreatedBy,
            UpdatedAt = r.UpdatedAt,
            UpdatedBy = r.UpdatedBy,
        };

    private static ExternalReferenceDto ToDto(ExternalReferenceRecord r, SystemView system)
    {
        var common = ToServiceDto(r, system);
        return new ExternalReferenceDto(r.Id, system.Code, r.SystemInstance, r.ExternalObjectType, r.ExternalKey)
        {
            PartyId = r.PartyId!.Value,
            MdmObjectType = common.MdmObjectType,
            MdmObjectId = common.MdmObjectId,
            SyncStatus = common.SyncStatus,
            LastSyncedVersion = common.LastSyncedVersion,
            Reconciled = common.Reconciled,
            Version = r.Version,
            CreatedAt = r.CreatedAt,
            CreatedBy = r.CreatedBy,
            UpdatedAt = r.UpdatedAt,
            UpdatedBy = r.UpdatedBy,
        };
    }

    private sealed record SystemView(string Code, bool HasInstances);
}

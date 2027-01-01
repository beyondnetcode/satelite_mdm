using System.Linq.Expressions;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Application.PartyRelationships;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.PartyRelationships;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de relaciones entre Parties. El tenant lo aplica el filtro global: la relación o la Party de otro no existen aquí.</summary>
internal sealed class PartyRelationshipRepository(MdmDbContext dbContext) : IPartyRelationshipRepository
{
    public async Task<PartyRelationship?> GetAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var row = await dbContext.PartyRelationships.FirstOrDefaultAsync(r => r.Id == id, cancellationToken).ConfigureAwait(false);
        if (row is null)
        {
            return null;
        }

        var terms = new RelationshipTerms(row.FromPartyId, row.ToPartyId, row.KindCode, new Validity(row.ValidFrom, row.ValidTo));
        return PartyRelationship.Load(new PartyRelationshipSnapshot(row.Id, terms, StatusOf(row)) { Audit = AuditMapper.ToProps(row), Version = row.Version });
    }

    public async Task<IAsyncDisposable> LockStartsAsync(string kindCode, CancellationToken cancellationToken = default)
    {
        // Siempre en este orden: el tenant y después el tipo. Quien cambia la regla solo toma el tipo, así que nadie se bloquea en cruz.
        var tenant = await SessionLock.WaitAsync(dbContext, SessionLock.RelationshipsOf(dbContext.CurrentTenantId), cancellationToken).ConfigureAwait(false);
        try
        {
            return new StartTurn(tenant, await SessionLock.WaitSharedAsync(dbContext, SessionLock.RulesOf(kindCode), cancellationToken).ConfigureAwait(false));
        }
        catch
        {
            await tenant.DisposeAsync().ConfigureAwait(false);
            throw;
        }
    }

    public async Task<RelationshipFacts> GetFactsAsync(RelationshipTerms terms, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(terms);
        var kind = await dbContext.RelationshipKinds.AsNoTracking().Include(k => k.RoleTypes)
            .FirstOrDefaultAsync(k => k.Code == terms.KindCode, cancellationToken).ConfigureAwait(false);
        var ids = new[] { terms.FromPartyId, terms.ToPartyId };
        var parties = await dbContext.Parties.AsNoTracking().Where(p => ids.Contains(p.Id)).Include(p => p.Roles)
            .ToDictionaryAsync(p => p.Id, cancellationToken).ConfigureAwait(false);
        var ofKind = await dbContext.PartyRelationships.AsNoTracking()
            .Where(r => r.KindCode == terms.KindCode && r.StatusId == RelationshipStatus.Active.Id)
            .Select(r => new { r.FromPartyId, r.ToPartyId, r.ValidFrom, r.ValidTo })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new RelationshipFacts(
            kind is null ? null : RelationshipKindRepository.ToKind(kind), ToRelated(parties, terms.FromPartyId), ToRelated(parties, terms.ToPartyId))
        {
            ClosesCycle = Reaches(ofKind.ToLookup(r => r.FromPartyId, r => r.ToPartyId), terms.ToPartyId, terms.FromPartyId),
            Overlaps = ofKind.Exists(r => r.FromPartyId == terms.FromPartyId && r.ToPartyId == terms.ToPartyId
                && new Validity(r.ValidFrom, r.ValidTo).Overlaps(terms.Validity)),
        };
    }

    public Task AddAsync(PartyRelationship relationship, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(relationship);
        cancellationToken.ThrowIfCancellationRequested();
        var terms = relationship.Terms;
        var row = new PartyRelationshipRecord
        {
            Id = relationship.RelationshipId,
            TenantId = dbContext.CurrentTenantId,
            FromPartyId = terms.FromPartyId,
            ToPartyId = terms.ToPartyId,
            KindCode = terms.KindCode,
        };
        Apply(relationship, row);
        dbContext.PartyRelationships.Add(row);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(PartyRelationship relationship, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(relationship);
        var row = await dbContext.PartyRelationships.FirstOrDefaultAsync(r => r.Id == relationship.RelationshipId, cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("La relación ya no existe en el maestro.");
        Apply(relationship, row);
        dbContext.Entry(row).Property(r => r.Version).OriginalValue = relationship.PersistedVersion;
    }

    internal static RelationshipStatus StatusOf(PartyRelationshipRecord row) =>
        row.StatusId == RelationshipStatus.Active.Id ? RelationshipStatus.Active : RelationshipStatus.Ended;

    private static void Apply(PartyRelationship relationship, PartyRelationshipRecord row)
    {
        (row.ValidFrom, row.ValidTo) = relationship.Terms.Validity;
        row.StatusId = (byte)relationship.Status.Id;
        row.Version = relationship.Version;
        AuditMapper.Apply(relationship.Audit.GetValue(), row);
    }

    private static RelatedParty? ToRelated(Dictionary<Guid, PartyRecord> rows, Guid id)
    {
        if (!rows.TryGetValue(id, out var row))
        {
            return null;
        }

        var party = PartyRecordMapper.ToParty(row);
        return new RelatedParty(id, party.Status, party.Roles);
    }

    private sealed class StartTurn(SessionLock tenant, SessionLock rules) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            await rules.DisposeAsync().ConfigureAwait(false);
            await tenant.DisposeAsync().ConfigureAwait(false);
        }
    }

    /// <summary>¿Se llega de una Party a otra siguiendo relaciones, de origen a destino?</summary>
    private static bool Reaches(ILookup<Guid, Guid> next, Guid start, Guid target)
    {
        var seen = new HashSet<Guid> { start };
        var pending = new Queue<Guid>(seen);
        while (pending.TryDequeue(out var current))
        {
            if (current == target)
            {
                return true;
            }

            foreach (var reached in next[current].Where(seen.Add))
            {
                pending.Enqueue(reached);
            }
        }

        return false;
    }
}

/// <summary>Lectura de las relaciones (R-01 y R-03), sin rastreo. El tenant lo aplica el filtro global del contexto.</summary>
internal sealed class PartyRelationshipReadStore(MdmDbContext dbContext) : IPartyRelationshipReadStore
{
    public async Task<PartyRelationshipDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct)
    {
        var row = await dbContext.PartyRelationships.AsNoTracking().FirstOrDefaultAsync(r => r.Id == id, ct).ConfigureAwait(false);
        return row is null ? null : (await DescribeAsync([row], today, ct).ConfigureAwait(false))[0];
    }

    public async Task<RelationshipRows> ListAsync(RelationshipFilter filter, RelationshipWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(window);
        var query = Filter(filter);
        int? total = window.WithTotal ? await query.CountAsync(ct).ConfigureAwait(false) : null;
        if (window.After is { } after)
        {
            query = query.Where(KeysetPaging.Beyond<PartyRelationshipRecord, DateTimeOffset>(r => r.CreatedAt, (after.Key, after.Id), descending: false));
        }

        var rows = await query.OrderBy(r => r.CreatedAt).ThenBy(r => r.Id).Skip(window.Skip).Take(window.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(window.Take).ToList();
        var last = rows.Count > window.Take ? new RelationshipPosition(PartySortKeys.Of(page[^1].CreatedAt), page[^1].Id) : null;
        return new RelationshipRows(await DescribeAsync(page, filter.Today, ct).ConfigureAwait(false), last, total);
    }

    private IQueryable<PartyRelationshipRecord> Filter(RelationshipFilter f)
    {
        Expression<Func<PartyRelationshipRecord, bool>>?[] conditions =
        [
            f.PartyId is { } party ? r => r.FromPartyId == party || r.ToPartyId == party : null,
            f.FromPartyId is { } from ? r => r.FromPartyId == from : null,
            f.ToPartyId is { } to ? r => r.ToPartyId == to : null,
            f.KindCode is { } kind ? r => r.KindCode == kind : null,
            f.CurrentOnly ? RoleRuleImpact.IsCurrent(f.Today) : null,
        ];
        return conditions.OfType<Expression<Func<PartyRelationshipRecord, bool>>>()
            .Aggregate(dbContext.PartyRelationships.AsNoTracking(), (filtered, condition) => filtered.Where(condition));
    }

    private async Task<IReadOnlyList<PartyRelationshipDto>> DescribeAsync(List<PartyRelationshipRecord> rows, DateOnly today, CancellationToken ct)
    {
        var ids = rows.SelectMany(r => new[] { r.FromPartyId, r.ToPartyId }).Distinct().ToArray();
        var labels = ids.Length == 0
            ? []
            : await dbContext.Parties.AsNoTracking().Where(p => ids.Contains(p.Id))
                .ToDictionaryAsync(p => p.Id, p => new PartyLabelDto(p.Code, p.LegalName), ct).ConfigureAwait(false);
        return [.. rows.Select(r =>
        {
            var status = PartyRelationshipRepository.StatusOf(r);
            return new PartyRelationshipDto(r.Id, r.FromPartyId, r.ToPartyId, r.KindCode)
            {
                FromParty = labels[r.FromPartyId],
                ToParty = labels[r.ToPartyId],
                ValidFrom = r.ValidFrom,
                ValidTo = r.ValidTo,
                IsCurrent = status == RelationshipStatus.Active && new Validity(r.ValidFrom, r.ValidTo).Includes(today),
                Status = status.Name,
                Version = r.Version,
                CreatedAt = r.CreatedAt,
                CreatedBy = r.CreatedBy,
                UpdatedAt = r.UpdatedAt,
                UpdatedBy = r.UpdatedBy,
            };
        })];
    }
}

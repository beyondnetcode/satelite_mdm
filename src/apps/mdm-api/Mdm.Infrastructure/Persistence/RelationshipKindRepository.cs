using System.Linq.Expressions;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.PartyRelationships;
using Mdm.Domain.Parties;
using Mdm.Domain.PartyRelationships;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de tipos de relación sobre <c>mdm.RelationshipKinds</c>. De momento solo cambia su regla de roles.</summary>
internal sealed class RelationshipKindRepository(MdmDbContext dbContext) : IRelationshipKindRepository
{
    public async Task<RelationshipKind?> GetAsync(string code, CancellationToken cancellationToken = default)
    {
        var row = await FindAsync(code, cancellationToken).ConfigureAwait(false);
        return row is null ? null : ToKind(row);
    }

    public async Task<IAsyncDisposable> LockRulesAsync(string code, CancellationToken cancellationToken = default) =>
        await SessionLock.WaitAsync(dbContext, SessionLock.RulesOf(code), cancellationToken).ConfigureAwait(false);

    public async Task<RoleRuleFacts> GetFactsAsync(
        RelationshipKind kind, (RoleRules Rules, DateOnly Day) change, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(kind);
        var roleTypes = await dbContext.PartyRoleTypes.AsNoTracking().ToDictionaryAsync(t => t.Code, t => t.IsActive, cancellationToken).ConfigureAwait(false);
        var affected = new RoleRuleImpact(dbContext, new ProposedRules(kind, change.Rules, change.Day)).Affected();
        return new RoleRuleFacts(roleTypes, await affected.IgnoreQueryFilters([MdmDbContext.TenantFilter]).AnyAsync(cancellationToken).ConfigureAwait(false));
    }

    public async Task UpdateAsync(RelationshipKind kind, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(kind);
        var row = await FindAsync(kind.Code, cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("El tipo de relación ya no existe en el catálogo.");
        row.Version = kind.Version;
        AuditMapper.Apply(kind.Audit.GetValue(), row);
        ApplyRule(row, RelationshipEnd.From, kind.Rules.From);
        ApplyRule(row, RelationshipEnd.To, kind.Rules.To);
        dbContext.Entry(row).Property(k => k.Version).OriginalValue = kind.PersistedVersion;
    }

    internal static RelationshipKind ToKind(RelationshipKindRecord row) => RelationshipKind.Load(
        new RelationshipKindSnapshot(row.Id, row.Code, new KindLabels(row.Name, row.FromLabel, row.ToLabel), row.IsActive)
        {
            Rules = new RoleRules(CodesOf(row, RelationshipEnd.From), CodesOf(row, RelationshipEnd.To)),
            FromRoleRequired = row.FromRoleRequired,
            ToRoleRequired = row.ToRoleRequired,
            Audit = AuditMapper.ToProps(row),
            Version = row.Version,
        });

    internal static List<string> CodesOf(RelationshipKindRecord row, RelationshipEnd end) =>
        [.. row.RoleTypes.Where(r => r.EndId == end.Id).Select(r => r.RoleTypeCode).Order(StringComparer.Ordinal)];

    private async Task<RelationshipKindRecord?> FindAsync(string code, CancellationToken ct) =>
        dbContext.RelationshipKinds.Local.FirstOrDefault(k => string.Equals(k.Code, code, StringComparison.Ordinal))
        ?? await dbContext.RelationshipKinds.Include(k => k.RoleTypes).FirstOrDefaultAsync(k => k.Code == code, ct).ConfigureAwait(false);

    private static void ApplyRule(RelationshipKindRecord row, RelationshipEnd end, IReadOnlyList<string> codes)
    {
        row.RoleTypes.RemoveAll(r => r.EndId == end.Id && !codes.Contains(r.RoleTypeCode));
        row.RoleTypes.AddRange(codes.Except(CodesOf(row, end))
            .Select(code => new RelationshipKindRoleTypeRecord { KindCode = row.Code, EndId = (byte)end.Id, RoleTypeCode = code }));
    }
}

/// <summary>Un extremo de una relación, para contarlo y listarlo.</summary>
internal sealed class RelationshipEndRow
{
    public required Guid RelationshipId { get; init; }

    public required Guid TenantId { get; init; }

    public required int EndId { get; init; }

    public required Guid PartyId { get; init; }

    public required string Code { get; init; }

    public required string LegalName { get; init; }
}

/// <summary>
/// Qué extremos de relaciones vigentes dejarían de cumplir una regla: su socio tiene hoy un rol de los que salen y ninguno de los que quedan. Un
/// extremo que queda sin regla no tiene ninguno.
/// </summary>
internal sealed class RoleRuleImpact(MdmDbContext db, ProposedRules proposed)
{
    public static Expression<Func<PartyRelationshipRecord, bool>> IsCurrent(DateOnly day)
    {
        var active = (byte)RelationshipStatus.Active.Id;
        return r => r.StatusId == active && r.ValidFrom <= day && (r.ValidTo == null || r.ValidTo >= day);
    }

    public IQueryable<PartyRelationshipRecord> Current() =>
        db.PartyRelationships.AsNoTracking().Where(r => r.KindCode == proposed.Kind.Code).Where(IsCurrent(proposed.Day));

    public string[] RemovedFrom(RelationshipEnd end) => [.. proposed.Kind.Rules.Of(end).Except(proposed.Rules.Of(end))];

    /// <summary>Los del tenant de la petición, o los de todos si quien llama quita el filtro.</summary>
    public IQueryable<RelationshipEndRow> Affected()
    {
        var from = Current().Join(Losing(RelationshipEnd.From), r => r.FromPartyId, p => p.Id, (r, p) => new RelationshipEndRow
        {
            RelationshipId = r.Id, TenantId = r.TenantId, EndId = 1, PartyId = p.Id, Code = p.Code, LegalName = p.LegalName,
        });
        var to = Current().Join(Losing(RelationshipEnd.To), r => r.ToPartyId, p => p.Id, (r, p) => new RelationshipEndRow
        {
            RelationshipId = r.Id, TenantId = r.TenantId, EndId = 2, PartyId = p.Id, Code = p.Code, LegalName = p.LegalName,
        });
        return from.Concat(to);
    }

    /// <summary>Los roles vigentes de esas Parties que salen de un extremo.</summary>
    public IQueryable<PartyRoleRecord> Held(RelationshipEnd end)
    {
        var removed = RemovedFrom(end);
        return CurrentRoles().Where(r => removed.Contains(r.RoleTypeCode));
    }

    private IQueryable<PartyRecord> Losing(RelationshipEnd end)
    {
        var kept = proposed.Rules.Of(end).ToArray();
        var hasRule = kept.Length > 0;
        var (held, current) = (Held(end), CurrentRoles());
        return db.Parties.AsNoTracking().Where(p => hasRule
            && held.Any(r => r.PartyId == p.Id)
            && !current.Any(r => r.PartyId == p.Id && kept.Contains(r.RoleTypeCode)));
    }

    private IQueryable<PartyRoleRecord> CurrentRoles()
    {
        var (day, active) = (proposed.Day, (byte)PartyRoleStatus.Active.Id);
        return db.PartyRoles.AsNoTracking().Where(r => r.StatusId == active && r.ValidFrom <= day && (r.ValidTo == null || r.ValidTo >= day));
    }
}

/// <summary>
/// Lo que rompería una regla de roles (C-25). Cuenta en todos los tenants, porque la regla es de todos y C-24 la rechaza igual; los socios que
/// nombra son solo los del tenant de la petición (ADR-0010).
/// </summary>
internal sealed class RelationshipKindImpactReadStore(MdmDbContext dbContext) : IRelationshipKindImpactReadStore
{
    private static readonly string[] AllTenants = [MdmDbContext.TenantFilter];

    public async Task<ImpactRows> GetAsync(ProposedRules proposed, ImpactWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(proposed);
        ArgumentNullException.ThrowIfNull(window);
        var impact = new RoleRuleImpact(dbContext, proposed);
        var current = await impact.Current().IgnoreQueryFilters(AllTenants).CountAsync(ct).ConfigureAwait(false);
        var affected = await impact.Affected().IgnoreQueryFilters(AllTenants).CountAsync(ct).ConfigureAwait(false);
        var (mine, others) = await CountRelationshipsAsync(impact, ct).ConfigureAwait(false);
        var query = impact.Affected();
        if (window.After is var (code, id, end))
        {
            query = query.Where(x => string.Compare(x.Code, code) > 0
                || (x.Code == code && (x.RelationshipId.CompareTo(id) > 0 || (x.RelationshipId == id && x.EndId > end))));
        }

        var rows = await query.OrderBy(x => x.Code).ThenBy(x => x.RelationshipId).ThenBy(x => x.EndId).Take(window.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(window.Take).ToList();
        var items = await DescribeAsync(page, impact, ct).ConfigureAwait(false);
        return new ImpactRows(current, affected, items)
        {
            AffectedRelationshipCount = mine + others,
            OtherTenantsRelationshipCount = others,
            Last = rows.Count > window.Take ? new ImpactPosition(page[^1].Code, page[^1].RelationshipId, page[^1].EndId) : null,
        };
    }

    /// <summary>Relaciones afectadas del tenant de la petición y de los demás: una con los dos extremos afectados cuenta una vez.</summary>
    private async Task<(int Mine, int Others)> CountRelationshipsAsync(RoleRuleImpact impact, CancellationToken ct)
    {
        var tenant = dbContext.CurrentTenantId;
        var counts = await impact.Affected().IgnoreQueryFilters(AllTenants)
            .Select(x => new { x.RelationshipId, IsMine = x.TenantId == tenant }).Distinct()
            .GroupBy(x => x.IsMine).Select(g => new { IsMine = g.Key, Count = g.Count() }).ToListAsync(ct).ConfigureAwait(false);
        return (counts.Where(c => c.IsMine).Sum(c => c.Count), counts.Where(c => !c.IsMine).Sum(c => c.Count));
    }

    private static async Task<IReadOnlyList<RelationshipKindImpactItemDto>> DescribeAsync(List<RelationshipEndRow> page, RoleRuleImpact impact, CancellationToken ct)
    {
        var held = new Dictionary<int, ILookup<Guid, string>>();
        foreach (var end in new[] { RelationshipEnd.From, RelationshipEnd.To })
        {
            var ids = page.Where(x => x.EndId == end.Id).Select(x => x.PartyId).Distinct().ToArray();
            var roles = ids.Length == 0
                ? []
                : await impact.Held(end).Where(r => ids.Contains(r.PartyId)).Select(r => new { r.PartyId, r.RoleTypeCode }).Distinct().ToListAsync(ct).ConfigureAwait(false);
            held[end.Id] = roles.ToLookup(r => r.PartyId, r => r.RoleTypeCode);
        }

        return [.. page.Select(x => new RelationshipKindImpactItemDto(
            x.RelationshipId, (x.EndId == RelationshipEnd.From.Id ? RelationshipEnd.From : RelationshipEnd.To).Name, x.PartyId, x.Code)
        {
            LegalName = x.LegalName,
            RoleTypeCodes = [.. held[x.EndId][x.PartyId].Order(StringComparer.Ordinal)],
        })];
    }
}

using System.Linq.Expressions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Parties;
using Mdm.Domain.PartyRelationships;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lectura de Party y sus catálogos, sin rastreo. El tenant lo aplica el filtro global del contexto.</summary>
internal sealed class PartyReadStore(MdmDbContext dbContext) : IPartyReadStore
{
    /// <summary>Solo en el predicado de búsqueda: ignora mayúsculas y tildes sin perder la distinción al guardar.</summary>
    private const string SearchCollation = "Latin1_General_100_CI_AI";

    public async Task<PartyDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct)
    {
        var row = await PartyQueries.WithParts(dbContext.Parties.AsNoTracking()).FirstOrDefaultAsync(p => p.Id == id, ct).ConfigureAwait(false);
        if (row is null)
        {
            return null;
        }

        var companies = await LabelsAsync(row.Roles, ct).ConfigureAwait(false);
        var sites = await SiteBook.LoadAsync(dbContext, (row.Establishments, today), ct).ConfigureAwait(false);
        var units = await BusinessUnitBook.LoadAsync(dbContext, row.BusinessUnits, ct).ConfigureAwait(false);
        return PartyDtoMapper.ToParty(row, today, new PartyContext(companies, sites, units));
    }

    public async Task<PartyRows> ListAsync(PartyFilter filter, PartyWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(window);
        var query = Filter(dbContext.Parties.AsNoTracking(), filter);
        int? total = window.WithTotal ? await query.CountAsync(ct).ConfigureAwait(false) : null;

        var rows = await PartyPaging.Order(PartyPaging.After(query, filter, window.After), filter)
            .Skip(window.Skip)
            .Take(window.Take + 1)
            .Include(p => p.Identifiers)
            .Include(p => p.Roles)
            .AsSplitQuery()
            .ToListAsync(ct)
            .ConfigureAwait(false);

        var page = rows.Take(window.Take).ToList();
        var labels = filter.IncludeRoles ? await LabelsAsync(page.SelectMany(p => p.Roles), ct).ConfigureAwait(false) : [];
        var last = rows.Count > window.Take ? PartyPaging.PositionOf(page[^1], filter.Sort) : null;
        return new PartyRows([.. page.Select(p => PartyDtoMapper.ToSummary(p, filter, labels))], last, total);
    }

    public async Task<IReadOnlyList<IdentifierSchemeDto>> ListIdentifierSchemesAsync(CancellationToken ct)
    {
        var rows = await dbContext.IdentifierSchemes.AsNoTracking().OrderBy(s => s.CountryCode).ThenBy(s => s.Code).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(PartyDtoMapper.ToScheme)];
    }

    public async Task<IReadOnlyList<PartyRoleTypeDto>> ListRoleTypesAsync(CancellationToken ct)
    {
        var rows = await dbContext.PartyRoleTypes.AsNoTracking().OrderBy(r => r.Name).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(PartyDtoMapper.ToRoleType)];
    }

    public async Task<IReadOnlyList<ClassificationSchemeDto>> ListClassificationSchemesAsync(CancellationToken ct)
    {
        var rows = await dbContext.PartyClassificationSchemes.AsNoTracking().Include(s => s.Values).OrderBy(s => s.Name).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(s => new ClassificationSchemeDto(
            s.Code, s.Name, s.IsActive, [.. s.Values.OrderBy(v => v.Position).Select(v => new ClassificationValueDto(v.Code, v.Name, v.IsActive))]))];
    }

    public async Task<IReadOnlyList<EstablishmentKindDto>> ListEstablishmentKindsAsync(CancellationToken ct) =>
        await dbContext.EstablishmentKinds.AsNoTracking()
            .OrderBy(k => k.Name)
            .Select(k => new EstablishmentKindDto(k.Code, k.Name, k.IsActive, k.IsSupported))
            .ToListAsync(ct)
            .ConfigureAwait(false);

    public async Task<IReadOnlyList<FillingSiteKindDto>> ListFillingSiteKindsAsync(CancellationToken ct) =>
        await dbContext.FillingSiteKinds.AsNoTracking()
            .OrderBy(k => k.Code)
            .Select(k => new FillingSiteKindDto(k.Code, k.Name, k.IsActive))
            .ToListAsync(ct)
            .ConfigureAwait(false);

    public async Task<IReadOnlyList<RelationshipKindDto>> ListRelationshipKindsAsync(CancellationToken ct)
    {
        var rows = await dbContext.RelationshipKinds.AsNoTracking().Include(k => k.RoleTypes).OrderBy(k => k.Name).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(k => new RelationshipKindDto(k.Code, k.Name, k.IsActive)
        {
            FromLabel = k.FromLabel,
            ToLabel = k.ToLabel,
            FromRoleTypeCodes = RelationshipKindRepository.CodesOf(k, RelationshipEnd.From),
            ToRoleTypeCodes = RelationshipKindRepository.CodesOf(k, RelationshipEnd.To),
            FromRoleRequired = k.FromRoleRequired,
            ToRoleRequired = k.ToRoleRequired,
            Version = k.Version,
            UpdatedAt = k.UpdatedAt,
            UpdatedBy = k.UpdatedBy,
        })];
    }

    private static IQueryable<PartyRecord> Filter(IQueryable<PartyRecord> query, PartyFilter f)
    {
        Expression<Func<PartyRecord, bool>>?[] conditions =
        [
            f.Statuses.Count == 0 ? null : HasStatus([.. f.Statuses.Select(s => (byte)s.Id)]),
            f.Type is null ? null : HasType((byte)f.Type.Id),
            f.RoleTypeCodes.Count == 0 ? null : HasCurrentRole([.. f.RoleTypeCodes], f.Day),
            f.BusinessUnitCodes.Count == 0 ? null : HasEffectiveUnit([.. f.BusinessUnitCodes], new AssignmentDay(f.Day, f.Today, OnlySystemsInUse: false)),
            f.CountryCode is null ? null : HasPrimaryOf(f.CountryCode, f.Day),
            f.Identifier is null ? null : HasIdentifier(f.Identifier),
            f.UpdatedSince is { } since ? p => (p.UpdatedAt ?? p.CreatedAt) >= since : null,
            string.IsNullOrEmpty(f.Search) ? null : Matches(f.Search, f.SearchIdentifier),
        ];
        return conditions.OfType<Expression<Func<PartyRecord, bool>>>().Aggregate(query, (filtered, condition) => filtered.Where(condition));
    }

    private static Expression<Func<PartyRecord, bool>> HasStatus(byte[] statuses) => p => statuses.Contains(p.StatusId);

    private static Expression<Func<PartyRecord, bool>> HasType(byte type) => p => p.TypeId == type;

    private static Expression<Func<PartyRecord, bool>> HasCurrentRole(string[] codes, DateOnly day)
    {
        var active = (byte)PartyRoleStatus.Active.Id;
        return p => p.Roles.Any(r =>
            codes.Contains(r.RoleTypeCode) && r.StatusId == active && r.ValidFrom <= day && (r.ValidTo == null || r.ValidTo >= day));
    }

    /// <summary>Lo mismo que <see cref="Party.IsEffective"/>, en la base.</summary>
    private static Expression<Func<PartyRecord, bool>> HasEffectiveUnit(string[] codes, AssignmentDay when)
    {
        var (day, isToday, active) = (when.AsOf, when.IsToday, (byte)PartyStatus.Active.Id);
        var enabling = EnablingRole.On(when);
        return p => (!isToday || p.StatusId == active) && p.BusinessUnits.Any(a =>
            codes.Contains(a.BusinessUnitCode) && a.ValidFrom <= day && (a.ValidTo == null || a.ValidTo >= day)
            && p.Roles.AsQueryable().Where(enabling).Any(r => r.Id == a.PartyRoleId));
    }

    private static Expression<Func<PartyRecord, bool>> HasPrimaryOf(string country, DateOnly day) => p => p.Identifiers.Any(i =>
        i.IsPrimary && i.CountryCode == country && i.ValidFrom <= day && (i.ValidTo == null || i.ValidTo >= day));

    private static Expression<Func<PartyRecord, bool>> HasIdentifier(IdentifierKey key)
    {
        var (country, scheme, value) = key;
        return p => p.Identifiers.Any(i => i.CountryCode == country && i.SchemeCode == scheme && i.Value == value);
    }

    private static Expression<Func<PartyRecord, bool>> Matches(string text, string? identifier) => p =>
        EF.Functions.Collate(p.Code, SearchCollation).Contains(text)
        || EF.Functions.Collate(p.LegalName, SearchCollation).Contains(text)
        || (p.TradeName != null && EF.Functions.Collate(p.TradeName, SearchCollation).Contains(text))
        || (identifier != null && p.Identifiers.Any(i => i.Value.Contains(identifier)));

    /// <summary>Código y razón social de las empresas que nombran los roles.</summary>
    private async Task<Dictionary<Guid, PartyLabelDto>> LabelsAsync(IEnumerable<PartyRoleRecord> roles, CancellationToken ct)
    {
        var ids = roles.Select(r => r.CompanyPartyId).OfType<Guid>().Distinct().ToArray();
        return ids.Length == 0
            ? []
            : await dbContext.Parties.AsNoTracking()
                .Where(p => ids.Contains(p.Id))
                .ToDictionaryAsync(p => p.Id, p => new PartyLabelDto(p.Code, p.LegalName), ct)
                .ConfigureAwait(false);
    }
}

/// <summary>Orden total de P-01 y continuación tras una posición (ADR-0261): el campo pedido y el <c>id</c>.</summary>
internal static class PartyPaging
{
    private static readonly Expression<Func<PartyRecord, string>> ByCode = p => p.Code;
    private static readonly Expression<Func<PartyRecord, string>> ByLegalName = p => p.LegalName;
    private static readonly Expression<Func<PartyRecord, DateTimeOffset>> ByCreatedAt = p => p.CreatedAt;
    private static readonly Expression<Func<PartyRecord, DateTimeOffset>> ByUpdatedAt = p => p.UpdatedAt ?? p.CreatedAt;

    public static IQueryable<PartyRecord> Order(IQueryable<PartyRecord> query, PartyFilter f) => f.Sort switch
    {
        PartySort.LegalName => Order(query, ByLegalName, f.Descending),
        PartySort.CreatedAt => Order(query, ByCreatedAt, f.Descending),
        PartySort.UpdatedAt => Order(query, ByUpdatedAt, f.Descending),
        _ => Order(query, ByCode, f.Descending),
    };

    public static IQueryable<PartyRecord> After(IQueryable<PartyRecord> query, PartyFilter f, PartyPosition? after) => (after, f.Sort) switch
    {
        (null, _) => query,
        (_, PartySort.LegalName) => query.Where(Beyond(ByLegalName, after, f.Descending)),
        (_, PartySort.CreatedAt) => query.Where(Beyond(ByCreatedAt, after, f.Descending)),
        (_, PartySort.UpdatedAt) => query.Where(Beyond(ByUpdatedAt, after, f.Descending)),
        _ => query.Where(Beyond(ByCode, after, f.Descending)),
    };

    public static PartyPosition PositionOf(PartyRecord row, PartySort sort) => new(
        sort switch
        {
            PartySort.LegalName => row.LegalName,
            PartySort.CreatedAt => PartySortKeys.Of(row.CreatedAt),
            PartySort.UpdatedAt => PartySortKeys.Of(row.UpdatedAt ?? row.CreatedAt),
            _ => row.Code,
        },
        row.Id);

    private static Expression<Func<PartyRecord, bool>> Beyond<TKey>(Expression<Func<PartyRecord, TKey>> key, PartyPosition after, bool descending) =>
        KeysetPaging.Beyond(key, (after.Key, after.Id), descending);

    private static IQueryable<PartyRecord> Order<TKey>(IQueryable<PartyRecord> query, Expression<Func<PartyRecord, TKey>> key, bool descending) =>
        (descending ? query.OrderByDescending(key) : query.OrderBy(key)).ThenBy(p => p.Id);
}

using System.Linq.Expressions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lectura de las asignaciones de unidades de negocio (BU-01, BU-02 y BU-06), sin rastreo. El tenant lo aplica el filtro global del contexto.</summary>
internal sealed class BusinessUnitAssignmentReadStore(MdmDbContext dbContext) : IBusinessUnitAssignmentReadStore
{
    public async Task<PartyBusinessUnitsDto?> ListAsync(Guid partyId, AssignmentDay day, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(day);
        var row = await PartyQueries.WithAssignments(dbContext.Parties.AsNoTracking()).FirstOrDefaultAsync(p => p.Id == partyId, ct).ConfigureAwait(false);
        if (row is null)
        {
            return null;
        }

        var book = await BusinessUnitBook.LoadAsync(dbContext, row.BusinessUnits, ct).ConfigureAwait(false);
        var party = PartyRecordMapper.ToParty(row);
        var sources = new AssignmentSources(
            row.Version,
            await dbContext.BusinessUnits.SumAsync(u => u.Version, ct).ConfigureAwait(false),
            await dbContext.ExternalSystems.SumAsync(s => s.Version, ct).ConfigureAwait(false));
        return new PartyBusinessUnitsDto([.. party.BusinessUnits.Select(a => book.Describe(party, a, day))], sources) { AsOf = day.AsOf, IsToday = day.IsToday };
    }

    public async Task<AssignmentRows> SearchAsync(AssignmentFilter filter, AssignmentWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(window);
        var query = Filter(filter);
        if (window.After is var (unit, code, id))
        {
            query = query.Where(x => string.Compare(x.Assignment.BusinessUnitCode, unit) > 0
                || (x.Assignment.BusinessUnitCode == unit
                    && (string.Compare(x.Party.Code, code) > 0 || (x.Party.Code == code && x.Assignment.Id.CompareTo(id) > 0))));
        }

        // Una fila de más dice si hay otra página sin contar el total.
        var found = await query
            .OrderBy(x => x.Assignment.BusinessUnitCode).ThenBy(x => x.Party.Code).ThenBy(x => x.Assignment.Id)
            .Take(window.Take + 1)
            .Select(x => new { x.Assignment.Id, x.Assignment.PartyId, x.Assignment.BusinessUnitCode, x.Party.Code })
            .ToListAsync(ct).ConfigureAwait(false);
        var page = found.Take(window.Take).ToList();
        var ids = page.Select(x => x.PartyId).Distinct().ToArray();
        var rows = await PartyQueries.WithAssignments(dbContext.Parties.AsNoTracking()).Where(p => ids.Contains(p.Id)).ToListAsync(ct).ConfigureAwait(false);
        var book = await BusinessUnitBook.LoadAsync(dbContext, [.. rows.SelectMany(p => p.BusinessUnits)], ct).ConfigureAwait(false);
        var parties = rows.ToDictionary(p => p.Id, PartyRecordMapper.ToParty);
        var items = page.Select(x =>
        {
            var party = parties[x.PartyId];
            return new BusinessUnitAssignmentDto(
                book.Describe(party, party.FindAssignment(x.Id)!, filter.Day), new PartyLabelDto(x.Code, party.Names.LegalName), party.Status.Name);
        }).ToList();
        var last = found.Count > window.Take ? page[^1] : null;
        return new AssignmentRows(items, last is null ? null : new AssignmentPosition(last.BusinessUnitCode, last.Code, last.Id));
    }

    private IQueryable<PartyAssignment> Filter(AssignmentFilter f)
    {
        var day = f.Day.AsOf;
        var query = dbContext.Parties.AsNoTracking().SelectMany(p => p.BusinessUnits, (p, a) => new PartyAssignment { Party = p, Assignment = a });
        Expression<Func<PartyAssignment, bool>>?[] conditions =
        [
            f.PartyId is { } party ? x => x.Party.Id == party : null,
            f.BusinessUnitCode is { } unit ? x => x.Assignment.BusinessUnitCode == unit : null,
            f.SystemCode is { } system ? UsesSystem((system, f.SystemInstanceCode), day) : null,
            HasStatus(f.Status, day),
            f.EffectiveOnly ? Covers(day) : null,
            f.EffectiveOnly ? IsEnabled(f.Day) : null,
            f.AssociableOnly ? IsAssociable(f.Day.Today) : null,
        ];
        return conditions.OfType<Expression<Func<PartyAssignment, bool>>>().Aggregate(query, (filtered, condition) => filtered.Where(condition));
    }

    /// <summary>Un sistema que usa ese día, y su instancia si se pide.</summary>
    private Expression<Func<PartyAssignment, bool>> UsesSystem((string Code, string? Instance) system, DateOnly day)
    {
        var (code, instance) = system;
        return x => x.Assignment.Systems.Any(s =>
            dbContext.ExternalSystems.Any(e => e.Id == s.ExternalSystemId && e.Code == code)
            && (instance == null || s.InstanceCode == instance)
            && s.AddedOn <= day && (s.RemovedOn == null || s.RemovedOn > day));
    }

    /// <summary>Lo mismo que <see cref="BusinessUnitAssignment.DisplayOn"/>, en la base: la página se corta allí.</summary>
    private static Expression<Func<PartyAssignment, bool>>? HasStatus(AssignmentStatusFilter status, DateOnly day)
    {
        var ended = (byte)AssignmentStatus.Ended.Id;
        return status switch
        {
            AssignmentStatusFilter.Ended => x => x.Assignment.StatusId == ended,
            AssignmentStatusFilter.Scheduled => x => x.Assignment.StatusId != ended && x.Assignment.ValidFrom > day,
            AssignmentStatusFilter.Current => IsCurrent(day),
            AssignmentStatusFilter.Expired => x => x.Assignment.StatusId != ended && x.Assignment.ValidTo < day,
            AssignmentStatusFilter.History => x => x.Assignment.StatusId == ended || x.Assignment.ValidTo < day,
            _ => null,
        };
    }

    private static Expression<Func<PartyAssignment, bool>> IsCurrent(DateOnly day)
    {
        var ended = (byte)AssignmentStatus.Ended.Id;
        return x => x.Assignment.StatusId != ended
            && x.Assignment.ValidFrom <= day && (x.Assignment.ValidTo == null || x.Assignment.ValidTo >= day);
    }

    private static Expression<Func<PartyAssignment, bool>> IsAssociable(DateOnly today)
    {
        var (ended, active) = ((byte)AssignmentStatus.Ended.Id, (byte)PartyStatus.Active.Id);
        return x => x.Party.StatusId == active && x.Assignment.StatusId != ended
            && (x.Assignment.ValidTo == null || (x.Assignment.ValidTo >= today && x.Assignment.ValidTo >= x.Assignment.ValidFrom));
    }

    private static Expression<Func<PartyAssignment, bool>> Covers(DateOnly day) =>
        x => x.Assignment.ValidFrom <= day && (x.Assignment.ValidTo == null || x.Assignment.ValidTo >= day);

    /// <summary>Con <see cref="Covers"/>, lo mismo que <see cref="Party.IsEffective"/>, en la base.</summary>
    private static Expression<Func<PartyAssignment, bool>> IsEnabled(AssignmentDay when)
    {
        var (isToday, active) = (when.IsToday, (byte)PartyStatus.Active.Id);
        var enabling = EnablingRole.On(when);
        return x => (!isToday || x.Party.StatusId == active) && x.Party.Roles.AsQueryable().Where(enabling).Any(r => r.Id == x.Assignment.PartyRoleId);
    }

    private sealed class PartyAssignment
    {
        public required PartyRecord Party { get; init; }

        public required PartyBusinessUnitRecord Assignment { get; init; }
    }
}

/// <summary>El rol que habilita una asignación: su intervalo cubre el día y, si el día es hoy, está activo.</summary>
internal static class EnablingRole
{
    public static Expression<Func<PartyRoleRecord, bool>> On(AssignmentDay when)
    {
        var (day, isToday, active) = (when.AsOf, when.IsToday, (byte)PartyRoleStatus.Active.Id);
        return r => r.ValidFrom <= day && (r.ValidTo == null || r.ValidTo >= day) && (!isToday || r.StatusId == active);
    }
}

/// <summary>Las unidades y los sistemas que nombran unas asignaciones, con lo que dicen hoy sus catálogos.</summary>
internal sealed class BusinessUnitBook
{
    private readonly Dictionary<string, BusinessUnitRecord> _units;
    private readonly Dictionary<Guid, ExternalSystemRecord> _systems;

    private BusinessUnitBook(Dictionary<string, BusinessUnitRecord> units, Dictionary<Guid, ExternalSystemRecord> systems)
    {
        _units = units;
        _systems = systems;
    }

    public static async Task<BusinessUnitBook> LoadAsync(MdmDbContext db, IReadOnlyCollection<PartyBusinessUnitRecord> assignments, CancellationToken ct)
    {
        var codes = assignments.Select(a => a.BusinessUnitCode).Distinct().ToArray();
        var ids = assignments.SelectMany(a => a.Systems).Select(s => s.ExternalSystemId).Distinct().ToArray();
        return new BusinessUnitBook(
            codes.Length == 0 ? [] : await db.BusinessUnits.AsNoTracking().Where(u => codes.Contains(u.Code)).ToDictionaryAsync(u => u.Code, ct).ConfigureAwait(false),
            ids.Length == 0
                ? []
                : await db.ExternalSystems.AsNoTracking().Where(s => ids.Contains(s.Id)).Include(s => s.Instances).ToDictionaryAsync(s => s.Id, ct).ConfigureAwait(false));
    }

    public PartyBusinessUnitDto Describe(Party party, BusinessUnitAssignment a, AssignmentDay day)
    {
        var unit = _units[a.BusinessUnitCode];
        return new PartyBusinessUnitDto(a.Id, party.PartyId, party.Version, a.RoleId)
        {
            BusinessUnitCode = unit.Code,
            BusinessUnitName = unit.Name,
            BusinessUnitIsActive = unit.IsActive,
            Status = a.Status.Name,
            DisplayStatus = a.DisplayOn(day.AsOf).ToString(),
            ValidFrom = a.Validity.From,
            ValidTo = a.Validity.To,
            AsOf = day.AsOf,
            IsCurrent = a.Validity.Includes(day.AsOf),
            IsEffective = party.IsEffective(a, day.AsOf, day.Today),
            Effectiveness = day.IsToday ? "full" : "intervals-only",
            Observations = a.Observations,
            Systems = [.. a.Systems.Where(s => !day.OnlySystemsInUse || s.IsInUseOn(day.AsOf)).Select(s => ToDto(s, day.AsOf))
                .OrderByDescending(s => s.RemovedOn is null).ThenBy(s => s.SystemCode, StringComparer.Ordinal).ThenBy(s => s.AddedOn).ThenBy(s => s.Id)],
            EndedAt = a.Closure?.At,
            EndedBy = a.Closure?.By,
            CreatedAt = a.Audit.CreatedAt,
            CreatedBy = a.Audit.CreatedBy,
            UpdatedAt = a.Audit.UpdatedAt,
            UpdatedBy = a.Audit.UpdatedBy,
        };
    }

    private PartyBusinessUnitSystemDto ToDto(SystemUse use, DateOnly day)
    {
        var row = _systems[use.SystemId];
        var system = ExternalSystemRecordMapper.ToExternalSystem(row);
        return new PartyBusinessUnitSystemDto(use.Id, row.Id, row.Code, row.Name)
        {
            SystemOrigin = system.Data.Origin.Name,
            SystemIsActive = system.Status == Domain.ExternalSystems.ExternalSystemStatus.Active,
            SystemInstanceCode = use.InstanceCode,
            SystemInstanceName = use.InstanceCode is null ? null : row.Instances.Find(i => i.Code == use.InstanceCode)?.Name,
            Status = use.IsInUse ? "InUse" : "Removed",
            AddedOn = use.AddedOn,
            RemovedOn = use.RemovedOn,
            InUseOnAsOf = use.IsInUseOn(day),
        };
    }
}

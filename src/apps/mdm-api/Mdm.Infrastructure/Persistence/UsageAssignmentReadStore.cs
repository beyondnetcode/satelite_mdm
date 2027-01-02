using System.Linq.Expressions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Services;
using Mdm.Application.Services.Abstractions;
using Mdm.Application.Services.DTOs;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lectura de las asociaciones de los usos (S-25 y S-28), sin rastreo. El tenant lo aplica el filtro global del contexto.</summary>
internal sealed class UsageAssignmentReadStore(MdmDbContext dbContext) : IUsageAssignmentReadStore
{
    public async Task<IReadOnlyList<UsageAssignmentDto>?> ListAsync((Guid ServiceId, UsageKind Kind) usage, AssignmentDay day, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(day);
        var (serviceId, kind) = (usage.ServiceId, (byte)usage.Kind.Id);
        // Un uso sin asociaciones es una lista vacía; uno que no existe, no.
        if (!await dbContext.ServiceUsages.AsNoTracking().AnyAsync(u => u.ServiceId == serviceId && u.KindId == kind, ct).ConfigureAwait(false))
        {
            return null;
        }

        var rows = await Rows().Where(x => x.Service.Id == serviceId && x.Assignment.KindId == kind)
            .OrderBy(x => x.Assignment.Party.Code).ThenBy(x => x.Assignment.BusinessUnitCode).ThenBy(x => x.Assignment.ValidFrom).ThenBy(x => x.Assignment.Id)
            .ToListAsync(ct).ConfigureAwait(false);
        return [.. await DescribeAsync(rows, day, ct).ConfigureAwait(false)];
    }

    public async Task<UsageAssignmentRows> SearchAsync(UsageAssignmentFilter filter, UsageAssignmentWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(window);
        var query = Filter(filter);
        if (window.After is var (code, usage, id))
        {
            // Por nombre, la compra va antes que la venta: al revés que su identificador.
            var kind = (byte)ServiceCodes.UsageOf(usage)!.Id;
            query = query.Where(x => string.Compare(x.Service.Code, code) > 0
                || (x.Service.Code == code && (x.Assignment.KindId < kind || (x.Assignment.KindId == kind && x.Assignment.Id.CompareTo(id) > 0))));
        }

        // Una fila de más dice si hay otra página sin contar el total.
        var found = await query.OrderBy(x => x.Service.Code).ThenByDescending(x => x.Assignment.KindId).ThenBy(x => x.Assignment.Id)
            .Take(window.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = found.Take(window.Take).ToList();
        var described = await DescribeAsync(page, filter.Day, ct).ConfigureAwait(false);
        var items = described.Zip(page, (dto, row) => new UsageAssignmentSearchDto(
            dto, row.Service.Code, ServiceRecordMapper.Of<ServiceStatus>(row.Service.StatusId).Name)).ToList();
        var last = found.Count > window.Take ? items[^1] : null;
        return new UsageAssignmentRows(items, last is null ? null : new UsageAssignmentPosition(last.ServiceCode, last.UsageKind, last.Id));
    }

    private IQueryable<Row> Rows() =>
        from assignment in dbContext.ServiceUsageAssignments.AsNoTracking().Include(a => a.Party)
        join service in dbContext.Services.AsNoTracking() on assignment.ServiceId equals service.Id
        select new Row { Service = service, Assignment = assignment };

    private IQueryable<Row> Filter(UsageAssignmentFilter f)
    {
        Expression<Func<Row, bool>>?[] conditions =
        [
            f.PartyId is { } party ? x => x.Assignment.PartyId == party : null,
            f.BusinessUnitCode is { } unit ? x => x.Assignment.BusinessUnitCode == unit : null,
            f.Kind is null ? null : HasKind((byte)f.Kind.Id),
            HasStatus(f.Status, f.Day.AsOf),
        ];
        return conditions.OfType<Expression<Func<Row, bool>>>().Aggregate(Rows(), (filtered, condition) => filtered.Where(condition));
    }

    private static Expression<Func<Row, bool>> HasKind(byte kind) => x => x.Assignment.KindId == kind;

    /// <summary>Lo mismo que <see cref="AssignmentPeriod.DisplayOn"/>, en la base: la página se corta allí.</summary>
    private static Expression<Func<Row, bool>>? HasStatus(AssignmentStatusFilter status, DateOnly day)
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

    private static Expression<Func<Row, bool>> IsCurrent(DateOnly day)
    {
        var ended = (byte)AssignmentStatus.Ended.Id;
        return x => x.Assignment.StatusId != ended && x.Assignment.ValidFrom <= day && (x.Assignment.ValidTo == null || x.Assignment.ValidTo >= day);
    }

    /// <summary>En el mismo orden, con lo que dice Socios de si cada empresa opera esa unidad.</summary>
    private async Task<List<UsageAssignmentDto>> DescribeAsync(List<Row> rows, AssignmentDay day, CancellationToken ct)
    {
        var ids = rows.Select(r => r.Assignment.PartyId).Distinct().ToArray();
        var companies = ids.Length == 0
            ? []
            : await PartyQueries.WithAssignments(dbContext.Parties.AsNoTracking()).Where(p => ids.Contains(p.Id)).ToListAsync(ct).ConfigureAwait(false);
        var parties = companies.ToDictionary(p => p.Id, PartyRecordMapper.ToParty);
        return [.. rows.Select(r => Describe(r, parties[r.Assignment.PartyId], day))];
    }

    private static UsageAssignmentDto Describe(Row row, Party company, AssignmentDay day)
    {
        var assignment = ServiceRecordMapper.ToAssignment(row.Assignment);
        var display = assignment.DisplayOn(day.AsOf);
        var isCurrent = display == AssignmentDisplay.Current;
        return new UsageAssignmentDto(assignment.Id, row.Service.Id, row.Service.Version, ServiceRecordMapper.Of<UsageKind>(row.Assignment.KindId).Name)
        {
            PartyId = company.PartyId,
            PartyCode = company.Code.GetValue(),
            BusinessUnitCode = assignment.Target.BusinessUnitCode,
            Status = assignment.Status.Name,
            DisplayStatus = display.ToString(),
            ValidFrom = assignment.Validity.From,
            ValidTo = assignment.Validity.To,
            AsOf = day.AsOf,
            IsCurrent = isCurrent,
            IsEffective = isCurrent && company.Operates(assignment.Target.BusinessUnitCode, day.AsOf, day.Today),
            EndedAt = assignment.Closure?.At,
            EndedBy = assignment.Closure?.By,
            EndReason = assignment.Closure?.Reason,
            CreatedAt = assignment.CreatedAt,
            CreatedBy = assignment.CreatedBy,
        };
    }

    private sealed class Row
    {
        public required ServiceRecord Service { get; init; }

        public required ServiceUsageAssignmentRecord Assignment { get; init; }
    }
}

namespace Mdm.Application.Services.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Services.Abstractions;
using Mdm.Application.Services.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Services;

/// <summary>S-25. <c>Status</c> llega como en la URL; sin <c>AsOf</c>, hoy.</summary>
public sealed record ListUsageAssignmentsQuery(Guid ServiceId, UsageKind Kind, string? Status = null, DateOnly? AsOf = null) : IQuery<IReadOnlyList<UsageAssignmentDto>>;

/// <summary>S-28. Los valores llegan como en la URL.</summary>
public sealed record SearchUsageAssignmentsQuery : IQuery<UsageAssignmentPageDto>
{
    public Guid? PartyId { get; init; }

    public string? BusinessUnitCode { get; init; }

    public string? UsageKind { get; init; }

    public string? Status { get; init; }

    public DateOnly? AsOf { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }
}

internal sealed class ListUsageAssignmentsQueryHandler(IUsageAssignmentReadStore store, BusinessClock clock)
    : IQueryHandler<ListUsageAssignmentsQuery, IReadOnlyList<UsageAssignmentDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<UsageAssignmentDto>>> Handle(ListUsageAssignmentsQuery request, CancellationToken cancellationToken)
    {
        if (AssignmentRules.StatusOf(request.Status) is not { } status)
        {
            return Result<IReadOnlyList<UsageAssignmentDto>>.Failure(ApplicationErrors.Validation.StatusInvalid);
        }

        var day = AssignmentRules.DayOf(request.AsOf, clock);
        var found = await store.ListAsync((request.ServiceId, request.Kind), day, cancellationToken).ConfigureAwait(false);
        return found is null
            ? Result<IReadOnlyList<UsageAssignmentDto>>.Failure(ServiceErrors.NotFound)
            : Result<IReadOnlyList<UsageAssignmentDto>>.Success([.. found.Where(a => AssignmentRules.Matches(a.DisplayStatus, status))]);
    }
}

internal sealed class SearchUsageAssignmentsQueryHandler(IUsageAssignmentReadStore store, BusinessClock clock)
    : IQueryHandler<SearchUsageAssignmentsQuery, UsageAssignmentPageDto>
{
    private const int DefaultLimit = 50;

    private static readonly string[] RequiredFilters = ["partyId", "businessUnitCode"];

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<UsageAssignmentPageDto>> Handle(SearchUsageAssignmentsQuery request, CancellationToken cancellationToken)
    {
        // Lo que no pagina; una consulta sin fecha es de hoy, y mañana es otra.
        var day = AssignmentRules.DayOf(request.AsOf, clock);
        var fingerprint = OpaqueCursor.FingerprintOf(new { Filters = request with { Limit = null, Cursor = null }, day.AsOf });
        var after = request.Cursor is null ? null : OpaqueCursor.Read<UsageAssignmentPosition>(request.Cursor, fingerprint);
        if (Check(request, after) is { } failure)
        {
            return Result<UsageAssignmentPageDto>.Failure(failure);
        }

        var filter = new UsageAssignmentFilter(day)
        {
            PartyId = request.PartyId,
            BusinessUnitCode = request.BusinessUnitCode,
            Kind = ServiceCodes.UsageOf(request.UsageKind),
            Status = AssignmentRules.StatusOf(request.Status)!.Value,
        };
        var rows = await store.SearchAsync(filter, new UsageAssignmentWindow(request.Limit ?? DefaultLimit, after), cancellationToken).ConfigureAwait(false);
        var next = rows.Last is null ? null : OpaqueCursor.Write(rows.Last, fingerprint);
        return Result<UsageAssignmentPageDto>.Success(new UsageAssignmentPageDto(rows.Items, next, next is not null));
    }

    /// <summary>Forma (400) y, después, filtro mínimo y límite (422).</summary>
    private static Result? Check(SearchUsageAssignmentsQuery q, UsageAssignmentPosition? after)
    {
        if (AssignmentRules.StatusOf(q.Status) is null)
        {
            return Result.Failure(ApplicationErrors.Validation.StatusInvalid);
        }

        if (q.UsageKind is not null && ServiceCodes.UsageOf(q.UsageKind) is null)
        {
            return Result.Failure(ServiceErrors.Validation.UsageKindInvalid);
        }

        return q.Cursor is not null && ServiceCodes.UsageOf(after?.UsageKind) is null
            ? Result.Failure(PartyListErrors.CursorInvalid)
            : ListingRules.CheckBounds([q.PartyId, q.BusinessUnitCode], RequiredFilters, q.Limit);
    }
}

namespace Mdm.Application.Parties.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>BU-01. <c>Status</c> llega como en la URL; sin <c>AsOf</c>, hoy y con todos los sistemas.</summary>
public sealed record ListPartyBusinessUnitsQuery(Guid PartyId, string? Status = null, DateOnly? AsOf = null) : IQuery<PartyBusinessUnitsDto>;

/// <summary>BU-02: una sola, hoy.</summary>
public sealed record GetPartyBusinessUnitQuery(Guid PartyId, Guid AssignmentId) : IQuery<PartyBusinessUnitsDto>;

/// <summary>BU-06. Los valores llegan como en la URL.</summary>
public sealed record SearchBusinessUnitAssignmentsQuery : IQuery<AssignmentPageDto>
{
    public Guid? PartyId { get; init; }

    public string? BusinessUnitCode { get; init; }

    public string? SystemCode { get; init; }

    public string? SystemInstanceCode { get; init; }

    public string? Status { get; init; }

    public bool EffectiveOnly { get; init; }

    public DateOnly? AsOf { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }

    /// <summary>Solo lo que hoy se puede asociar a un servicio, y sin buscar por sistema ni por si son efectivas: lo que ve quien no ve organizaciones (D-133).</summary>
    public bool AssociableOnly { get; init; }
}

/// <summary>Códigos de error propios de BU-06.</summary>
public static class AssignmentListErrors
{
    /// <summary>Una instancia se busca con su sistema.</summary>
    public const string FilterCombinationInvalid = "validation.filter_combination_invalid";

    /// <summary>Qué empresas usan un sistema, o desde cuándo tienen el rol que habilita la unidad, son datos de la organización: no los ve quien solo ve servicios.</summary>
    public const string FilterForbidden = "party_business_unit.filter_forbidden";
}

internal sealed class ListPartyBusinessUnitsQueryHandler(IBusinessUnitAssignmentReadStore store, BusinessClock clock)
    : IQueryHandler<ListPartyBusinessUnitsQuery, PartyBusinessUnitsDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PartyBusinessUnitsDto>> Handle(ListPartyBusinessUnitsQuery request, CancellationToken cancellationToken)
    {
        if (AssignmentRules.StatusOf(request.Status) is not { } status)
        {
            return Result<PartyBusinessUnitsDto>.Failure(ApplicationErrors.Validation.StatusInvalid);
        }

        var found = await store.ListAsync(request.PartyId, AssignmentRules.DayOf(request.AsOf, clock), cancellationToken).ConfigureAwait(false);
        return found is null
            ? Result<PartyBusinessUnitsDto>.Failure(PartyErrors.NotFound)
            : Result<PartyBusinessUnitsDto>.Success(found with { Items = [.. found.Items.Where(a => AssignmentRules.Matches(a.DisplayStatus, status))] });
    }
}

internal sealed class GetPartyBusinessUnitQueryHandler(IBusinessUnitAssignmentReadStore store, BusinessClock clock)
    : IQueryHandler<GetPartyBusinessUnitQuery, PartyBusinessUnitsDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PartyBusinessUnitsDto>> Handle(GetPartyBusinessUnitQuery request, CancellationToken cancellationToken)
    {
        var found = await store.ListAsync(request.PartyId, AssignmentRules.DayOf(null, clock), cancellationToken).ConfigureAwait(false);
        var wanted = found?.Items.FirstOrDefault(a => a.Id == request.AssignmentId);
        return wanted is null
            ? Result<PartyBusinessUnitsDto>.Failure(PartyErrors.NotFound)
            : Result<PartyBusinessUnitsDto>.Success(found! with { Items = [wanted] });
    }
}

internal sealed class SearchBusinessUnitAssignmentsQueryHandler(IBusinessUnitAssignmentReadStore store, BusinessClock clock)
    : IQueryHandler<SearchBusinessUnitAssignmentsQuery, AssignmentPageDto>
{
    private const int DefaultLimit = 50;

    private static readonly string[] RequiredFilters = ["partyId", "businessUnitCode", "systemCode"];

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<AssignmentPageDto>> Handle(SearchBusinessUnitAssignmentsQuery request, CancellationToken cancellationToken)
    {
        // Lo que no pagina; una consulta sin fecha es de hoy, y mañana es otra.
        var day = AssignmentRules.DayOf(request.AsOf, clock);
        var fingerprint = OpaqueCursor.FingerprintOf(new { Filters = request with { Limit = null, Cursor = null }, day.AsOf });
        var after = request.Cursor is null ? null : OpaqueCursor.Read<AssignmentPosition>(request.Cursor, fingerprint);
        if (Check(request, after) is { } failure)
        {
            return Result<AssignmentPageDto>.Failure(failure);
        }

        var filter = new AssignmentFilter(day)
        {
            PartyId = request.PartyId,
            BusinessUnitCode = request.BusinessUnitCode,
            SystemCode = request.SystemCode,
            SystemInstanceCode = request.SystemInstanceCode,
            Status = AssignmentRules.StatusOf(request.Status)!.Value,
            EffectiveOnly = request.EffectiveOnly,
            AssociableOnly = request.AssociableOnly,
        };
        var rows = await store.SearchAsync(filter, new AssignmentWindow(request.Limit ?? DefaultLimit, after), cancellationToken).ConfigureAwait(false);
        var next = rows.Last is null ? null : OpaqueCursor.Write(rows.Last, fingerprint);
        return Result<AssignmentPageDto>.Success(new AssignmentPageDto(rows.Items, next, next is not null));
    }

    /// <summary>Forma (400); después, el permiso para buscar por sistema o solo las efectivas (403) y, al final, filtro mínimo y límite (422).</summary>
    private static Result? Check(SearchBusinessUnitAssignmentsQuery q, AssignmentPosition? after)
    {
        if (AssignmentRules.StatusOf(q.Status) is null)
        {
            return Result.Failure(ApplicationErrors.Validation.StatusInvalid);
        }

        if (q.SystemInstanceCode is not null && q.SystemCode is null)
        {
            return Result.Failure(AssignmentListErrors.FilterCombinationInvalid, [new(ApplicationErrors.FieldDetail, "systemInstanceCode")]);
        }

        if (q.Cursor is not null && after is null)
        {
            return Result.Failure(PartyListErrors.CursorInvalid);
        }

        if (q.AssociableOnly && (q.SystemCode is not null || q.EffectiveOnly))
        {
            return Result.Failure(AssignmentListErrors.FilterForbidden);
        }

        return ListingRules.CheckBounds([q.PartyId, q.BusinessUnitCode, q.SystemCode], RequiredFilters, q.Limit);
    }
}

internal static class AssignmentRules
{
    private static readonly Dictionary<string, AssignmentStatusFilter> Statuses =
        Enum.GetValues<AssignmentStatusFilter>().ToDictionary(s => s.ToString().ToLowerInvariant());

    /// <summary>El filtro con ese nombre; nulo si no lo hay. Sin nombre, todas.</summary>
    public static AssignmentStatusFilter? StatusOf(string? name) =>
        Statuses.TryGetValue(name ?? "all", out var status) ? status : null;

    public static AssignmentDay DayOf(DateOnly? asOf, BusinessClock clock) => new(asOf ?? clock.Today, clock.Today, asOf is not null);

    public static bool Matches(string displayStatus, AssignmentStatusFilter filter) => filter switch
    {
        AssignmentStatusFilter.All => true,
        AssignmentStatusFilter.History => displayStatus is nameof(AssignmentDisplay.Expired) or nameof(AssignmentDisplay.Ended),
        _ => displayStatus == filter.ToString(),
    };
}

/// <summary>Los topes comunes de una consulta que busca por cursor en todo el maestro.</summary>
internal static class ListingRules
{
    /// <summary>Tamaño de la página por desplazamiento si no se dice.</summary>
    public const int DefaultPageSize = 20;

    private const int MaxLimit = 200;
    private const int MaxPageSize = 100;
    private const int MaxOffsetDepth = 10_000;

    /// <summary>400: la paginación por desplazamiento (obsoleta) no va con la de cursor y tiene un fondo.</summary>
    public static string? CheckOffset(int? page, int? pageSize, bool byCursor)
    {
        if (page is null && pageSize is null)
        {
            return null;
        }

        if (byCursor)
        {
            return PartyListErrors.PaginationModeConflict;
        }

        if (page < 1)
        {
            return ApplicationErrors.Validation.PageInvalid;
        }

        if (pageSize is < 1 or > MaxPageSize)
        {
            return ApplicationErrors.Validation.PageSizeInvalid;
        }

        return (long)(page ?? 1) * (pageSize ?? DefaultPageSize) > MaxOffsetDepth ? PartyListErrors.PageTooDeep : null;
    }

    /// <summary>422: falta el filtro mínimo (ADR-0283 D2), y el fallo dice cuáles valen, o el límite está fuera de rango.</summary>
    public static Result? CheckBounds(object?[] filters, string[] accepted, int? limit)
    {
        if (Array.TrueForAll(filters, f => f is null))
        {
            return Result.Failure(PartyListErrors.FilterRequired, [new("requiredFilters", accepted)]);
        }

        return CheckLimit(limit);
    }

    public static Result? CheckLimit(int? limit) => limit is < 1 or > MaxLimit ? Result.Failure(PartyListErrors.LimitOutOfRange) : null;
}

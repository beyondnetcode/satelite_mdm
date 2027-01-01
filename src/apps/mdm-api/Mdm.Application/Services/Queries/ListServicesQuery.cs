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

/// <summary>S-01: lista y búsqueda de servicios. Los literales son los del contrato.</summary>
public sealed record ListServicesQuery : IQuery<ServicePageDto>
{
    public const int DefaultPageSize = 20;

    public string? Search { get; init; }

    public string? UsageKind { get; init; }

    public bool UsableOnly { get; init; }

    public string? Status { get; init; }

    public bool? ActivationPending { get; init; }

    public string? CategoryCode { get; init; }

    public string? UnitOfMeasureCode { get; init; }

    public bool? IsIntegratedLogisticsService { get; init; }

    public DateOnly? AsOf { get; init; }

    public DateTimeOffset? UpdatedSince { get; init; }

    public bool IncludeTaxTreatments { get; init; }

    public string? SortBy { get; init; }

    public string? SortOrder { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }

    public int? Page { get; init; }

    public int? PageSize { get; init; }

    /// <summary>Paginación por desplazamiento, obsoleta: la de <c>page</c> y <c>pageSize</c>, y la de quien no dice ninguna.</summary>
    public bool ByOffset => Limit is null && Cursor is null;
}

/// <summary>Códigos de error propios del listado; los de paginación y límites son los de P-01.</summary>
public static class ServiceListErrors
{
    public const string BooleanInvalid = "validation.boolean_invalid";

    /// <summary>La sincronización trae lo que cambió, se pueda usar o no: con <c>usableOnly</c> se perderían los bloqueados.</summary>
    public const string FilterCombinationInvalid = "validation.filter_combination_invalid";
}

internal sealed class ListServicesQueryHandler(IServiceReadStore store, BusinessClock clock) : IQueryHandler<ListServicesQuery, ServicePageDto>
{
    private const int DefaultLimit = 50;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ServicePageDto>> Handle(ListServicesQuery request, CancellationToken cancellationToken)
    {
        var broken = ServiceListRules.Check(request, clock.UtcNow);
        if (broken is not null)
        {
            return Result<ServicePageDto>.Failure(broken);
        }

        var filter = ServiceListRules.ToFilter(request, clock.Today);
        return request.ByOffset
            ? await ByOffsetAsync(request, filter, cancellationToken).ConfigureAwait(false)
            : await ByCursorAsync(request, filter, cancellationToken).ConfigureAwait(false);
    }

    private async Task<Result<ServicePageDto>> ByOffsetAsync(ListServicesQuery request, ServiceFilter filter, CancellationToken ct)
    {
        var size = request.PageSize ?? ListServicesQuery.DefaultPageSize;
        var window = new ServiceWindow(size, Skip: ((request.Page ?? 1) - 1) * size, WithTotal: true);
        var rows = await store.ListAsync(filter, window, ct).ConfigureAwait(false);
        return Result<ServicePageDto>.Success(new ServicePageDto(rows.Items, null, false) { TotalCount = rows.TotalCount });
    }

    private async Task<Result<ServicePageDto>> ByCursorAsync(ListServicesQuery request, ServiceFilter filter, CancellationToken ct)
    {
        // La huella lleva todo lo que filtra u ordena, no lo que pagina.
        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        ServicePosition? after = null;
        if (request.Cursor is not null)
        {
            after = OpaqueCursor.Read<ServicePosition>(request.Cursor, fingerprint);
            if (after?.Key is null || !IsKeyOf(after.Key, filter.Sort))
            {
                return Result<ServicePageDto>.Failure(PartyListErrors.CursorInvalid);
            }
        }

        var rows = await store.ListAsync(filter, new ServiceWindow(request.Limit ?? DefaultLimit, after), ct).ConfigureAwait(false);
        var next = rows.Last is null ? null : OpaqueCursor.Write(rows.Last, fingerprint);
        return Result<ServicePageDto>.Success(new ServicePageDto(rows.Items, next, next is not null));
    }

    private static bool IsKeyOf(string key, ServiceSort sort) =>
        sort is ServiceSort.Code or ServiceSort.Name || PartySortKeys.TryInstant(key, out _);
}

/// <summary>Reglas de la consulta: forma (400) y, después, filtro y límites (422).</summary>
internal static class ServiceListRules
{
    private const int MaxLimit = 200;
    private const int MaxPageSize = 100;
    private const int MaxOffsetDepth = 10_000;
    private const int MaxSyncDays = 31;
    private const int SearchMaxLength = 200;
    private const int CatalogCodeMaxLength = 50;

    private static readonly string[] RequiredFilters =
        ["search", "usageKind", "status", "activationPending", "categoryCode", "unitOfMeasureCode", "isIntegratedLogisticsService", "updatedSince"];

    private static readonly Dictionary<string, ServiceSort> Sorts = new()
    {
        ["code"] = ServiceSort.Code,
        ["name"] = ServiceSort.Name,
        ["createdAt"] = ServiceSort.CreatedAt,
        ["updatedAt"] = ServiceSort.UpdatedAt,
    };

    public static Result? Check(ListServicesQuery q, DateTimeOffset now)
    {
        if ((CheckPaging(q) ?? CheckValues(q) ?? CheckLimits(q, now)) is { } error)
        {
            return Result.Failure(error);
        }

        // ADR-0283 D2: sin ningún filtro no se consulta el maestro entero.
        return IsFiltered(q) ? null : Result.Failure(PartyListErrors.FilterRequired, [new("requiredFilters", RequiredFilters)]);
    }

    public static ServiceFilter ToFilter(ListServicesQuery q, DateOnly today) => new(q.AsOf ?? today)
    {
        Search = DomainGuards.NormalizeOptionalText(q.Search),
        Usage = ServiceCodes.UsageOf(q.UsageKind),
        UsableOnly = q.UsableOnly,
        Status = ServiceCodes.StatusOf(q.Status),
        ActivationPending = q.ActivationPending,
        CategoryCode = q.CategoryCode,
        UnitOfMeasureCode = q.UnitOfMeasureCode,
        IsIntegrated = q.IsIntegratedLogisticsService,
        UpdatedSince = q.UpdatedSince,
        // La sincronización fija el orden: quien la usa avanza por la última fecha vista.
        Sort = q.UpdatedSince is null ? Sorts[q.SortBy ?? "code"] : ServiceSort.UpdatedAt,
        Descending = q.UpdatedSince is null && q.SortOrder == "desc",
        IncludeTreatments = q.IncludeTaxTreatments,
    };

    private static string? CheckPaging(ListServicesQuery q)
    {
        if (!q.ByOffset)
        {
            return q.Page is null && q.PageSize is null ? null : PartyListErrors.PaginationModeConflict;
        }

        if (q.Page < 1)
        {
            return ApplicationErrors.Validation.PageInvalid;
        }

        if (q.PageSize is < 1 or > MaxPageSize)
        {
            return ApplicationErrors.Validation.PageSizeInvalid;
        }

        return (long)(q.Page ?? 1) * (q.PageSize ?? 1) > MaxOffsetDepth ? PartyListErrors.PageTooDeep : null;
    }

    private static string? CheckValues(ListServicesQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.SortBy is not null && !Sorts.ContainsKey(q.SortBy), ApplicationErrors.Validation.SortByInvalid),
            (q.SortOrder is not (null or "asc" or "desc"), ApplicationErrors.Validation.SortOrderInvalid),
            (q.Status is not null && ServiceCodes.StatusOf(q.Status) is null, ApplicationErrors.Validation.StatusInvalid),
            (q.UsageKind is not null && ServiceCodes.UsageOf(q.UsageKind) is null, ServiceErrors.Validation.UsageKindInvalid),
            (q.Search?.Trim().Length > SearchMaxLength, ApplicationErrors.Validation.SearchTooLong),
            (q.CategoryCode?.Length > CatalogCodeMaxLength, ServiceErrors.Validation.CategoryTooLong),
            (q.UnitOfMeasureCode?.Length > CatalogCodeMaxLength, ServiceErrors.Validation.UnitTooLong),
            (q.UsableOnly && q.UpdatedSince is not null, ServiceListErrors.FilterCombinationInvalid),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    private static string? CheckLimits(ListServicesQuery q, DateTimeOffset now)
    {
        if (q.Limit is < 1 or > MaxLimit)
        {
            return PartyListErrors.LimitOutOfRange;
        }

        return q.UpdatedSince < now.AddDays(-MaxSyncDays) ? PartyListErrors.RangeExceeded : null;
    }

    private static bool IsFiltered(ListServicesQuery q) =>
        q.ActivationPending is not null || q.IsIntegratedLogisticsService is not null || q.UpdatedSince is not null
        || Array.Exists([q.Search, q.UsageKind, q.Status, q.CategoryCode, q.UnitOfMeasureCode], v => !string.IsNullOrWhiteSpace(v));
}

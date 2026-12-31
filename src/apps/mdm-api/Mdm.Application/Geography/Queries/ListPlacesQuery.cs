namespace Mdm.Application.Geography.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Regional;

/// <summary>PL-01. Los valores llegan como en la URL; el manejador los valida: primero la forma (400) y después los límites (422).</summary>
public sealed record ListPlacesQuery : IQuery<PlacePageDto>
{
    public const int DefaultPageSize = 20;

    public string? Name { get; init; }

    public string? NameMatch { get; init; }

    public string? SchemeCode { get; init; }

    public string? Code { get; init; }

    public string? PathPrefix { get; init; }

    public Guid? ParentId { get; init; }

    public string? CountryCode { get; init; }

    public string? Type { get; init; }

    public int? Level { get; init; }

    public IReadOnlyList<string> Statuses { get; init; } = [];

    public bool UsableForAddresses { get; init; }

    public DateOnly? AsOf { get; init; }

    public string? View { get; init; }

    public string? SortBy { get; init; }

    public string? SortOrder { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }

    public int? Page { get; init; }

    public int? PageSize { get; init; }

    /// <summary>Paginación por desplazamiento, obsoleta: es la de PL-01 mientras no se pida <c>limit</c> o <c>cursor</c>.</summary>
    public bool ByOffset => Limit is null && Cursor is null;
}

/// <summary>Página de PL-01; <c>TotalCount</c> solo en la paginación por desplazamiento.</summary>
public sealed record PlacePageDto(IReadOnlyList<PlaceSummaryDto> Items, string? NextCursor, int? TotalCount);

/// <summary>Códigos de error propios de las consultas de lugares.</summary>
public static class PlaceQueryErrors
{
    public const string NameLength = "validation.search_name_length";
    public const string NameMatchInvalid = "validation.name_match_invalid";
    public const string SearchTooBroad = "validation.search_too_broad";
    public const string SchemeRequiresCode = "validation.scheme_requires_code";
    public const string CodeRequired = "validation.code_value_required";
    public const string CodeTooLong = "validation.code_value_too_long";
    public const string PathTooLong = "validation.path_too_long";
    public const string ParentInvalid = "validation.parent_id_invalid";
    public const string TypeInvalid = "validation.place_type_invalid";
    public const string LevelInvalid = "validation.level_invalid";
    public const string LevelRequiresCountry = "validation.level_requires_country";
    public const string UsableInvalid = "validation.usable_for_addresses_invalid";
    public const string ViewInvalid = "validation.view_invalid";
}

internal sealed class ListPlacesQueryHandler(IPlaceReadStore store, TimeProvider clock) : IQueryHandler<ListPlacesQuery, PlacePageDto>
{
    private const int DefaultLimit = 50;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PlacePageDto>> Handle(ListPlacesQuery request, CancellationToken cancellationToken)
    {
        if (PlaceListRules.Check(request) is { } error)
        {
            return Result<PlacePageDto>.Failure(error);
        }

        var filter = PlaceListRules.ToFilter(request, BusinessClock.Today(clock));
        return request.ByOffset
            ? await ByOffsetAsync(request, filter, cancellationToken).ConfigureAwait(false)
            : await ByCursorAsync(request, filter, cancellationToken).ConfigureAwait(false);
    }

    private async Task<Result<PlacePageDto>> ByOffsetAsync(ListPlacesQuery request, PlaceFilter filter, CancellationToken ct)
    {
        var size = request.PageSize ?? ListPlacesQuery.DefaultPageSize;
        var rows = await store.ListAsync(filter, new PlaceWindow(size, Skip: ((request.Page ?? 1) - 1) * size, WithTotal: true), ct).ConfigureAwait(false);
        return Result<PlacePageDto>.Success(new PlacePageDto(rows.Items, null, rows.TotalCount));
    }

    private async Task<Result<PlacePageDto>> ByCursorAsync(ListPlacesQuery request, PlaceFilter filter, CancellationToken ct)
    {
        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        PlacePosition? after = null;
        if (request.Cursor is not null)
        {
            after = OpaqueCursor.Read<PlacePosition>(request.Cursor, fingerprint);
            if (after?.Key is null || (filter.Sort == PlaceSort.UpdatedAt && !PartySortKeys.TryInstant(after.Key, out _)))
            {
                return Result<PlacePageDto>.Failure(PartyListErrors.CursorInvalid);
            }
        }

        var rows = await store.ListAsync(filter, new PlaceWindow(request.Limit ?? DefaultLimit, after), ct).ConfigureAwait(false);
        var next = rows.Last is null ? null : OpaqueCursor.Write(rows.Last, fingerprint);
        return Result<PlacePageDto>.Success(new PlacePageDto(rows.Items, next, null));
    }
}

/// <summary>Reglas de PL-01 (API-MDM-003 §4.4 y §5.1).</summary>
internal static class PlaceListRules
{
    private const int MaxLimit = 200;
    private const int MaxPageSize = 100;
    private const int MaxOffsetDepth = 10_000;
    private const int MinNameLength = 2;
    private const int MaxNameLength = 100;
    private const int MaxPathLength = 400;
    private const int MaxLevel = 6;

    private static readonly Dictionary<string, PlaceSort> Sorts = new()
    {
        ["name"] = PlaceSort.Name,
        ["path"] = PlaceSort.Path,
        ["updatedAt"] = PlaceSort.UpdatedAt,
    };

    public static string? Check(ListPlacesQuery q) => CheckPaging(q) ?? CheckValues(q) ?? CheckCombinations(q) ?? CheckLimits(q);

    public static PlaceFilter ToFilter(ListPlacesQuery q, DateOnly today) => new(q.AsOf ?? today)
    {
        Name = q.Name is null ? null : GeographyText.NormalizeName(q.Name),
        NameContains = q.NameMatch == "contains",
        SchemeCode = q.SchemeCode,
        CodeValue = q.Code is null ? null : GeographyText.NormalizeCode(q.Code),
        PathPrefix = q.PathPrefix,
        ParentId = q.ParentId,
        CountryCode = q.CountryCode,
        Type = GeographyLiterals.Find<PlaceType>(q.Type),
        Level = q.Level,
        Statuses = q.Statuses.Count == 0
            ? [PlaceStatus.Active, PlaceStatus.Inactive]
            : [.. q.Statuses.Select(s => GeographyLiterals.Find<PlaceStatus>(s)!)],
        UsableForAddresses = q.UsableForAddresses,
        Sort = Sorts[q.SortBy ?? "name"],
        Descending = q.SortOrder == "desc",
    };

    private static string? CheckPaging(ListPlacesQuery q)
    {
        if (!q.ByOffset)
        {
            return q.Page is not null || q.PageSize is not null ? PartyListErrors.PaginationModeConflict : null;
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

    private static string? CheckValues(ListPlacesQuery q) => CheckSearch(q) ?? CheckScope(q) ?? CheckPresentation(q);

    private static string? CheckSearch(ListPlacesQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.Name is not null && GeographyText.NormalizeName(q.Name).Length is < MinNameLength or > MaxNameLength, PlaceQueryErrors.NameLength),
            (q.NameMatch is not (null or "prefix" or "contains"), PlaceQueryErrors.NameMatchInvalid),
            (q.Code is not null && PlaceCodes.Check(q.Code) is not null, PlaceQueryErrors.CodeTooLong),
            (q.PathPrefix?.Length > MaxPathLength, PlaceQueryErrors.PathTooLong),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    private static string? CheckScope(ListPlacesQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.CountryCode is not null && CountryCode.Find(q.CountryCode) is null, PartyErrors.Validation.CountryCodeInvalid),
            (q.Type is not null && GeographyLiterals.Find<PlaceType>(q.Type) is null, PlaceQueryErrors.TypeInvalid),
            (q.Level is < 0 or > MaxLevel, PlaceQueryErrors.LevelInvalid),
            (q.Statuses.Any(s => GeographyLiterals.Find<PlaceStatus>(s) is null), ApplicationErrors.Validation.StatusInvalid),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    private static string? CheckPresentation(ListPlacesQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.View is not (null or "minimal" or "path"), PlaceQueryErrors.ViewInvalid),
            (q.SortBy is not null && !Sorts.ContainsKey(q.SortBy), ApplicationErrors.Validation.SortByInvalid),
            (q.SortOrder is not (null or "asc" or "desc"), ApplicationErrors.Validation.SortOrderInvalid),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    private static string? CheckCombinations(ListPlacesQuery q)
    {
        if (q.SchemeCode is not null && q.Code is null)
        {
            return PlaceQueryErrors.SchemeRequiresCode;
        }

        // «Contiene» no usa índice: se acota a un país o a los hijos de un lugar.
        if (q is { NameMatch: "contains", CountryCode: null, ParentId: null })
        {
            return PlaceQueryErrors.SearchTooBroad;
        }

        return q is { Level: not null, CountryCode: null } ? PlaceQueryErrors.LevelRequiresCountry : null;
    }

    private static string? CheckLimits(ListPlacesQuery q)
    {
        if (q.Limit is < 1 or > MaxLimit)
        {
            return PartyListErrors.LimitOutOfRange;
        }

        // ADR-0283 D2: tipo, nivel, estado y fecha solos no acotan el maestro.
        var filtered = q.ParentId is not null
            || Array.Exists([q.Name, q.Code, q.PathPrefix, q.CountryCode], v => !string.IsNullOrWhiteSpace(v));
        return filtered ? null : PartyListErrors.FilterRequired;
    }
}

/// <summary>Un código oficial tal como llega en la URL.</summary>
internal static class PlaceCodes
{
    private const int MaxLength = 35;

    /// <summary>Su error, o nulo si tiene un largo válido.</summary>
    public static string? Check(string? raw) => GeographyText.NormalizeCode(raw ?? string.Empty).Length switch
    {
        0 => PlaceQueryErrors.CodeRequired,
        > MaxLength => PlaceQueryErrors.CodeTooLong,
        _ => null,
    };
}

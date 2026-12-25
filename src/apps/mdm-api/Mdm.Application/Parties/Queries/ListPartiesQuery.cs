namespace Mdm.Application.Parties.Queries;

using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>P-01. Los valores llegan como en la URL; el manejador los valida en el orden del contrato: 400 y después 422.</summary>
public sealed record ListPartiesQuery : IQuery<PartyPageDto>
{
    public const int DefaultPageSize = 20;

    public string? Search { get; init; }

    public IReadOnlyList<string> RoleTypeCodes { get; init; } = [];

    public DateOnly? AsOf { get; init; }

    public DateTimeOffset? UpdatedSince { get; init; }

    public bool IncludeRoles { get; init; }

    public string? Status { get; init; }

    public string? Type { get; init; }

    public string? CountryCode { get; init; }

    public string? SchemeCode { get; init; }

    public string? IdentifierValue { get; init; }

    public string? SortBy { get; init; }

    public string? SortOrder { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }

    public int? Page { get; init; }

    public int? PageSize { get; init; }

    /// <summary>Paginación por desplazamiento, obsoleta: la eligen <c>page</c> y <c>pageSize</c>.</summary>
    public bool ByOffset => Page is not null || PageSize is not null;
}

/// <summary>Códigos de error propios del listado.</summary>
public static class PartyListErrors
{
    public const string RoleTypeCodesTooMany = "validation.role_type_codes_too_many";
    public const string IdentifierFilterIncomplete = "validation.identifier_filter_incomplete";
    public const string PaginationModeConflict = "validation.pagination_mode_conflict";
    public const string PageTooDeep = "validation.page_too_deep";
    public const string CursorInvalid = "validation.cursor_invalid";
    public const string LimitInvalid = "validation.limit_invalid";
    public const string IncludeInvalid = "validation.include_invalid";

    /// <summary>La sincronización por rol (roles perdidos en el intervalo) aún no está en MDM: se rechaza en vez de dar un resultado incompleto.</summary>
    public const string RoleSyncNotSupported = "validation.role_sync_not_supported";

    /// <summary>Las unidades de negocio aún no están en MDM.</summary>
    public const string BusinessUnitFilterNotSupported = "validation.business_unit_filter_not_supported";

    // 422
    public const string FilterRequired = "validation.filter_required";
    public const string LimitOutOfRange = "validation.limit_out_of_range";
    public const string RangeExceeded = "validation.range_exceeded";
}

internal sealed class ListPartiesQueryHandler(IPartyReadStore store, TimeProvider clock) : IQueryHandler<ListPartiesQuery, PartyPageDto>
{
    private const int DefaultLimit = 50;

    public async Task<Result<PartyPageDto>> Handle(ListPartiesQuery request, CancellationToken cancellationToken)
    {
        var error = PartyListRules.Check(request, clock.GetUtcNow());
        if (error is not null)
        {
            return Result<PartyPageDto>.Failure(error);
        }

        var filter = PartyListRules.ToFilter(request, PartyClock.Today(clock));
        return request.ByOffset
            ? await ByOffsetAsync(request, filter, cancellationToken).ConfigureAwait(false)
            : await ByCursorAsync(request, filter, cancellationToken).ConfigureAwait(false);
    }

    private async Task<Result<PartyPageDto>> ByOffsetAsync(ListPartiesQuery request, PartyFilter filter, CancellationToken ct)
    {
        var size = request.PageSize ?? ListPartiesQuery.DefaultPageSize;
        var window = new PartyWindow(size, Skip: ((request.Page ?? 1) - 1) * size, WithTotal: true);
        var rows = await store.ListAsync(filter, window, ct).ConfigureAwait(false);
        return Result<PartyPageDto>.Success(new PartyPageDto(rows.Items, null, false) { TotalCount = rows.TotalCount });
    }

    private async Task<Result<PartyPageDto>> ByCursorAsync(ListPartiesQuery request, PartyFilter filter, CancellationToken ct)
    {
        var fingerprint = PartyCursor.FingerprintOf(request);
        PartyPosition? after = null;
        if (request.Cursor is not null && !PartyCursor.TryRead(request.Cursor, fingerprint, filter.Sort, out after))
        {
            return Result<PartyPageDto>.Failure(PartyListErrors.CursorInvalid);
        }

        var limit = request.Limit ?? DefaultLimit;
        // Una fila de más dice si hay otra página sin contar el total.
        var rows = await store.ListAsync(filter, new PartyWindow(limit, after), ct).ConfigureAwait(false);
        var next = rows.Last is null ? null : PartyCursor.Write(rows.Last, fingerprint);
        return Result<PartyPageDto>.Success(new PartyPageDto(rows.Items, next, next is not null));
    }
}

/// <summary>Reglas de la consulta: forma (400) y, después, filtro y límites (422).</summary>
internal static class PartyListRules
{
    private const int MaxRoleTypeCodes = 10;
    private const int MaxLimit = 200;
    private const int MaxPageSize = 100;
    private const int MaxOffsetDepth = 10_000;
    private const int MaxSyncDays = 31;
    private const int SearchMaxLength = 200;
    private const int MinIdentifierSearch = 4;

    private static readonly Dictionary<string, PartySort> Sorts = new()
    {
        ["code"] = PartySort.Code,
        ["legalName"] = PartySort.LegalName,
        ["createdAt"] = PartySort.CreatedAt,
        ["updatedAt"] = PartySort.UpdatedAt,
    };

    public static string? Check(ListPartiesQuery q, DateTimeOffset now) =>
        CheckPaging(q) ?? CheckValues(q) ?? CheckIdentifier(q) ?? CheckLimits(q, now);

    public static PartyFilter ToFilter(ListPartiesQuery q, DateOnly today)
    {
        var searchValue = IdentifierInput.Normalize(q.Search);
        var byIdentifier = q.SchemeCode is not null;
        return new PartyFilter(q.AsOf ?? today)
        {
            Search = q.Search?.Trim(),
            SearchIdentifier = searchValue.Length >= MinIdentifierSearch ? searchValue : null,
            RoleTypeCodes = q.RoleTypeCodes,
            Statuses = StatusesOf(q),
            Type = PartyCodes.TypeOf(q.Type),
            CountryCode = byIdentifier ? null : q.CountryCode,
            Identifier = byIdentifier ? new IdentifierInput(q.CountryCode, q.SchemeCode, q.IdentifierValue).ToKey() : null,
            UpdatedSince = q.UpdatedSince,
            // La sincronización fija el orden: quien la usa avanza por la última fecha vista.
            Sort = q.UpdatedSince is null ? Sorts[q.SortBy ?? "code"] : PartySort.UpdatedAt,
            Descending = q.UpdatedSince is null && q.SortOrder == "desc",
            IncludeRoles = q.IncludeRoles,
        };
    }

    /// <summary>
    /// Sin <c>status</c>, todas menos las archivadas y fusionadas; la búsqueda exacta por identificador y la sincronización las
    /// incluyen, para saber que el identificador está ocupado y para que el consumidor las retire.
    /// </summary>
    private static IReadOnlyList<PartyStatus> StatusesOf(ListPartiesQuery q)
    {
        if (PartyCodes.StatusOf(q.Status) is { } status)
        {
            return [status];
        }

        return q.SchemeCode is not null || q.UpdatedSince is not null ? [] : [PartyStatus.Active, PartyStatus.Suspended];
    }

    private static string? CheckPaging(ListPartiesQuery q)
    {
        if (!q.ByOffset)
        {
            return null;
        }

        if (q.Limit is not null || q.Cursor is not null)
        {
            return PartyListErrors.PaginationModeConflict;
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

    private static string? CheckValues(ListPartiesQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.SortBy is not null && !Sorts.ContainsKey(q.SortBy), ApplicationErrors.Validation.SortByInvalid),
            (q.SortOrder is not (null or "asc" or "desc"), ApplicationErrors.Validation.SortOrderInvalid),
            (q.Status is not null && PartyCodes.StatusOf(q.Status) is null, ApplicationErrors.Validation.StatusInvalid),
            (q.Type is not null && PartyCodes.TypeOf(q.Type) is null, PartyErrors.Validation.TypeInvalid),
            (q.Search?.Trim().Length > SearchMaxLength, ApplicationErrors.Validation.SearchTooLong),
            (q.RoleTypeCodes.Count > MaxRoleTypeCodes, PartyListErrors.RoleTypeCodesTooMany),
            (q.CountryCode is not null && !PartyValidationRules.IsCountry(q.CountryCode), PartyErrors.Validation.CountryCodeInvalid),
            (q.UpdatedSince is not null && q.RoleTypeCodes.Count > 0, PartyListErrors.RoleSyncNotSupported),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    /// <summary>Esquema y valor van siempre juntos y con el país; el país puede ir solo.</summary>
    private static string? CheckIdentifier(ListPartiesQuery q)
    {
        if (q.SchemeCode is null && q.IdentifierValue is null)
        {
            return null;
        }

        return q.SchemeCode is null || q.IdentifierValue is null || q.CountryCode is null ? PartyListErrors.IdentifierFilterIncomplete : null;
    }

    private static string? CheckLimits(ListPartiesQuery q, DateTimeOffset now)
    {
        if (q.Limit is < 1 or > MaxLimit)
        {
            return PartyListErrors.LimitOutOfRange;
        }

        if (q.UpdatedSince < now.AddDays(-MaxSyncDays))
        {
            return PartyListErrors.RangeExceeded;
        }

        // ADR-0283 D2: sin ningún filtro no se consulta el maestro entero.
        var filtered = q.RoleTypeCodes.Count > 0 || q.UpdatedSince is not null
            || Array.Exists([q.Search, q.Status, q.Type, q.CountryCode], v => !string.IsNullOrWhiteSpace(v));
        return filtered ? null : PartyListErrors.FilterRequired;
    }
}

/// <summary>
/// Cursor opaco (ADR-0261): base64url de <c>{v, k, f}</c>, con la última posición y la huella de los filtros. Uno ilegible, de otra
/// versión o de otra consulta no vale.
/// </summary>
internal static class PartyCursor
{
    private const int Version = 1;

    private sealed record Payload(int V, PartyPosition? K, string F);

    public static string Write(PartyPosition last, string fingerprint) =>
        Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(new Payload(Version, last, fingerprint)))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');

#pragma warning disable S107 // El cursor, contra qué se comprueba y lo leído.
    public static bool TryRead(string cursor, string fingerprint, PartySort sort, out PartyPosition? position)
#pragma warning restore S107
    {
        position = null;
        try
        {
            var base64 = cursor.Replace('-', '+').Replace('_', '/');
            var payload = JsonSerializer.Deserialize<Payload>(Convert.FromBase64String(base64.PadRight((base64.Length + 3) / 4 * 4, '=')));
            if (payload is not { V: Version, K.Key: not null } || payload.F != fingerprint || !IsKeyOf(payload.K.Key, sort))
            {
                return false;
            }

            position = payload.K;
            return true;
        }
        catch (Exception ex) when (ex is FormatException or JsonException)
        {
            return false;
        }
    }

    /// <summary>Todo lo que filtra u ordena; no lo que pagina.</summary>
    public static string FingerprintOf(ListPartiesQuery query)
    {
        var filters = JsonSerializer.Serialize(query with { Limit = null, Cursor = null });
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(filters)))[..16];
    }

    private static bool IsKeyOf(string key, PartySort sort) =>
        sort is PartySort.Code or PartySort.LegalName || PartySortKeys.TryInstant(key, out _);
}

/// <summary>Una fecha como clave de orden del cursor, sin perder precisión.</summary>
public static class PartySortKeys
{
    public static string Of(DateTimeOffset instant) => instant.ToString("O", System.Globalization.CultureInfo.InvariantCulture);

    public static bool TryInstant(string key, out DateTimeOffset instant) => DateTimeOffset.TryParseExact(
        key, "O", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out instant);
}

namespace Mdm.Application.Parties.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;

/// <summary>F-12. Los valores llegan como en la URL.</summary>
public sealed record SearchFillingSitesQuery : IQuery<FillingSitePageDto>
{
    public Guid? PartyId { get; init; }

    public Guid? EstablishmentId { get; init; }

    public string? Code { get; init; }

    public string? Status { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }
}

/// <summary>F-13: de uno a cincuenta; los que no existen se omiten.</summary>
public sealed record GetFillingSitesBatchQuery(IReadOnlyCollection<Guid> Ids) : IQuery<IReadOnlyList<FillingSiteDto>>
{
    public const int MaxIds = 50;
}

/// <summary>F-14.</summary>
public sealed record ListFillingSitesByPlaceQuery(Guid PlaceId, int? Limit = null, string? Cursor = null) : IQuery<FillingSitePageDto>;

/// <summary>Códigos de error propios de F-13.</summary>
public static class FillingSiteListErrors
{
    public const string IdsRequired = "validation.ids_required";
    public const string TooManyIds = "validation.too_many_ids";
    public const string IdsInvalid = "validation.ids_invalid";
}

internal sealed class SearchFillingSitesQueryHandler(IFillingSiteReadStore store, BusinessClock clock) : IQueryHandler<SearchFillingSitesQuery, FillingSitePageDto>
{
    private static readonly string[] RequiredFilters = ["partyId", "code"];

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<FillingSitePageDto>> Handle(SearchFillingSitesQuery request, CancellationToken cancellationToken)
    {
        var code = request.Code is null ? null : Code.Create(request.Code);
        var filter = new FillingSiteFilter(clock.Today)
        {
            PartyId = request.PartyId,
            EstablishmentId = request.EstablishmentId,
            Code = code?.GetValue(),
            Status = FillingSiteListing.StatusOf(request.Status),
        };
        var fingerprint = FillingSiteListing.FingerprintOf(filter);
        var after = FillingSiteListing.PositionOf(request.Cursor, fingerprint);
        var failure = (code?.FirstErrorCode() ?? CheckForm(request, filter, after)) is { } error
            ? Result.Failure(error)
            : ListingRules.CheckBounds([filter.PartyId, filter.Code], RequiredFilters, request.Limit);
        return failure is { } invalid
            ? Result<FillingSitePageDto>.Failure(invalid)
            : await FillingSiteListing.ReadAsync(store, (filter, request.Limit, after, fingerprint), cancellationToken).ConfigureAwait(false);
    }

    /// <summary>400: un estado o un cursor que no valen.</summary>
    private static string? CheckForm(SearchFillingSitesQuery q, FillingSiteFilter filter, FillingSitePosition? after)
    {
        if (q.Status is not null && filter.Status is null)
        {
            return ApplicationErrors.Validation.StatusInvalid;
        }

        return q.Cursor is not null && after is null ? PartyListErrors.CursorInvalid : null;
    }
}

internal sealed class GetFillingSitesBatchQueryHandler(IFillingSiteReadStore store, BusinessClock clock)
    : IQueryHandler<GetFillingSitesBatchQuery, IReadOnlyList<FillingSiteDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<FillingSiteDto>>> Handle(GetFillingSitesBatchQuery request, CancellationToken cancellationToken) => request.Ids.Count switch
    {
        0 => Result<IReadOnlyList<FillingSiteDto>>.Failure(FillingSiteListErrors.IdsRequired),
        > GetFillingSitesBatchQuery.MaxIds => Result<IReadOnlyList<FillingSiteDto>>.Failure(FillingSiteListErrors.TooManyIds),
        _ => Result<IReadOnlyList<FillingSiteDto>>.Success(await store.FindAsync(request.Ids, clock.Today, cancellationToken).ConfigureAwait(false)),
    };
}

internal sealed class ListFillingSitesByPlaceQueryHandler(IFillingSiteReadStore store, BusinessClock clock)
    : IQueryHandler<ListFillingSitesByPlaceQuery, FillingSitePageDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<FillingSitePageDto>> Handle(ListFillingSitesByPlaceQuery request, CancellationToken cancellationToken)
    {
        var filter = new FillingSiteFilter(clock.Today) { PlaceId = request.PlaceId };
        var fingerprint = FillingSiteListing.FingerprintOf(filter);
        var after = FillingSiteListing.PositionOf(request.Cursor, fingerprint);
        if (request.Cursor is not null && after is null)
        {
            return Result<FillingSitePageDto>.Failure(PartyListErrors.CursorInvalid);
        }

        if (!await store.PlaceExistsAsync(request.PlaceId, cancellationToken).ConfigureAwait(false))
        {
            return Result<FillingSitePageDto>.Failure(DomainErrors.Geography.PlaceNotFound);
        }

        return ListingRules.CheckLimit(request.Limit) is { } failure
            ? Result<FillingSitePageDto>.Failure(failure)
            : await FillingSiteListing.ReadAsync(store, (filter, request.Limit, after, fingerprint), cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Lo común de las dos consultas que paginan.</summary>
internal static class FillingSiteListing
{
    private const int DefaultLimit = 50;

    private static readonly Dictionary<string, FillingSiteStatus> Statuses =
        new[] { FillingSiteStatus.Active, FillingSiteStatus.Inactive, FillingSiteStatus.Closed }.ToDictionary(s => s.Name.ToLowerInvariant());

    /// <summary>El estado con ese nombre en la URL; nulo si no se pide o no lo hay.</summary>
    public static FillingSiteStatus? StatusOf(string? name) => Statuses.GetValueOrDefault(name ?? string.Empty);

    /// <summary>El día no cuenta: ningún filtro depende de él.</summary>
    public static string FingerprintOf(FillingSiteFilter f) =>
        OpaqueCursor.FingerprintOf(new { f.PartyId, f.EstablishmentId, f.Code, Status = f.Status?.Name, f.PlaceId });

    public static FillingSitePosition? PositionOf(string? cursor, string fingerprint) =>
        cursor is null ? null : OpaqueCursor.Read<FillingSitePosition>(cursor, fingerprint);

    public static async Task<Result<FillingSitePageDto>> ReadAsync(
        IFillingSiteReadStore store, (FillingSiteFilter Filter, int? Limit, FillingSitePosition? After, string Fingerprint) page, CancellationToken ct)
    {
        var rows = await store.SearchAsync(page.Filter, new FillingSiteWindow(page.Limit ?? DefaultLimit, page.After), ct).ConfigureAwait(false);
        var next = rows.Last is null ? null : OpaqueCursor.Write(rows.Last, page.Fingerprint);
        return Result<FillingSitePageDto>.Success(new FillingSitePageDto(rows.Items, next, next is not null));
    }
}

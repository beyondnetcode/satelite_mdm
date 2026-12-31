namespace Mdm.Application.Geography.Successions;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>SU-01. Exige el lugar, las que esperan decisión o un rango completo de fechas de efecto.</summary>
public sealed record ListSuccessionsQuery : IQuery<CursorPage<SuccessionSummaryDto>>
{
    public string? Status { get; init; }

    public string? Type { get; init; }

    public Guid? PlaceId { get; init; }

    public DateOnly? EffectiveFrom { get; init; }

    public DateOnly? EffectiveTo { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }
}

/// <summary>SU-03.</summary>
public sealed record GetSuccessionQuery(Guid Id) : IQuery<SuccessionDto>;

/// <summary>SU-06: las del tenant de la petición.</summary>
public sealed record ListAffectedAddressesQuery(Guid SuccessionId) : IQuery<CursorPage<AffectedAddressDto>>
{
    public string? ReviewStatus { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }
}

/// <summary>Errores de SU-01.</summary>
public static class SuccessionListErrors
{
    /// <summary>422: el rango pasa de <see cref="MaxDays"/> días.</summary>
    public const string RangeExceeded = "validation.range_exceeded";

    public const int MaxDays = 31;
}

internal sealed class ListSuccessionsQueryHandler(ISuccessionReadStore store) : IQueryHandler<ListSuccessionsQuery, CursorPage<SuccessionSummaryDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<CursorPage<SuccessionSummaryDto>>> Handle(ListSuccessionsQuery request, CancellationToken cancellationToken)
    {
        var filter = new SuccessionFilter
        {
            Status = GeographyLiterals.Find<SuccessionStatus>(request.Status),
            Type = GeographyLiterals.Find<SuccessionType>(request.Type),
            PlaceId = request.PlaceId,
            EffectiveFrom = request.EffectiveFrom,
            EffectiveTo = request.EffectiveTo,
        };
        if (Check(request, filter) is { } error)
        {
            return Result<CursorPage<SuccessionSummaryDto>>.Failure(error);
        }

        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = CursorLists.Resume<SuccessionPosition>(request.Cursor, fingerprint);
        if (after.IsFailure)
        {
            return Result<CursorPage<SuccessionSummaryDto>>.Failure(after.Error);
        }

        var page = await store.ListAsync(filter, CursorLists.SliceOf(after.Value, request.Limit), cancellationToken).ConfigureAwait(false);
        return Result<CursorPage<SuccessionSummaryDto>>.Success(CursorLists.PageOf(page, fingerprint));
    }

    private static string? Check(ListSuccessionsQuery q, SuccessionFilter filter)
    {
        if ((q.Status is not null && filter.Status is null) || (q.Type is not null && filter.Type is null))
        {
            return q.Status is not null && filter.Status is null ? ApplicationErrors.Validation.StatusInvalid : SuccessionErrors.TypeInvalid;
        }

        return CheckRange(q) ?? CursorLists.CheckLimit(q.Limit) ?? CheckNarrow(q, filter);
    }

    private static string? CheckRange(ListSuccessionsQuery q) => q.EffectiveFrom > q.EffectiveTo ? PartyErrors.Validation.DateInvalid : null;

    /// <summary>Las aplicadas y las rechazadas crecen sin fin: sin lugar, piden un rango corto.</summary>
    private static string? CheckNarrow(ListSuccessionsQuery q, SuccessionFilter filter)
    {
        if (q.PlaceId is not null || SuccessionStatus.Proposed.Equals(filter.Status))
        {
            return null;
        }

        if (q is not { EffectiveFrom: { } from, EffectiveTo: { } to })
        {
            return PartyListErrors.FilterRequired;
        }

        return to.DayNumber - from.DayNumber + 1 > SuccessionListErrors.MaxDays ? SuccessionListErrors.RangeExceeded : null;
    }
}

internal sealed class GetSuccessionQueryHandler(ISuccessionReadStore store) : IQueryHandler<GetSuccessionQuery, SuccessionDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<SuccessionDto>> Handle(GetSuccessionQuery request, CancellationToken cancellationToken)
    {
        var succession = await store.GetAsync(request.Id, cancellationToken).ConfigureAwait(false);
        return succession is null ? Result<SuccessionDto>.Failure(SuccessionErrors.NotFound) : Result<SuccessionDto>.Success(succession);
    }
}

internal sealed class ListAffectedAddressesQueryHandler(ISuccessionReadStore store) : IQueryHandler<ListAffectedAddressesQuery, CursorPage<AffectedAddressDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<CursorPage<AffectedAddressDto>>> Handle(ListAffectedAddressesQuery request, CancellationToken cancellationToken) =>
        AffectedAddresses.ReadAsync(store, request, cancellationToken);
}

/// <summary>La lista de SU-06, que SU-04 también devuelve: su cursor vale para las dos.</summary>
internal static class AffectedAddresses
{
    public static async Task<Result<CursorPage<AffectedAddressDto>>> ReadAsync(ISuccessionReadStore store, ListAffectedAddressesQuery request, CancellationToken ct)
    {
        var status = GeographyLiterals.Find<AddressReviewStatus>(request.ReviewStatus);
        var error = request.ReviewStatus is not null && status is null ? SuccessionErrors.ReviewStatusInvalid : CursorLists.CheckLimit(request.Limit);
        if (error is not null)
        {
            return Result<CursorPage<AffectedAddressDto>>.Failure(error);
        }

        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = CursorLists.Resume<AddressPosition>(request.Cursor, fingerprint);
        if (after.IsFailure || !await store.ExistsAsync(request.SuccessionId, ct).ConfigureAwait(false))
        {
            return Result<CursorPage<AffectedAddressDto>>.Failure(after.IsFailure ? after.Error : SuccessionErrors.NotFound);
        }

        var page = await store.ListAffectedAsync((request.SuccessionId, status), CursorLists.SliceOf(after.Value, request.Limit), ct).ConfigureAwait(false);
        return Result<CursorPage<AffectedAddressDto>>.Success(CursorLists.PageOf(page, fingerprint));
    }
}

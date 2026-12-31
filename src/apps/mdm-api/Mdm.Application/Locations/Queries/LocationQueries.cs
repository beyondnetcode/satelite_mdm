namespace Mdm.Application.Locations.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Locations.DTOs;
using Mdm.Application.Parties;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel.Validators;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>LO-03.</summary>
public sealed record GetLocationQuery(Guid LocationId) : IQuery<LocationDto>;

/// <summary>LO-09: a quién afecta corregirla.</summary>
public sealed record ListLocationUsesQuery(Guid LocationId) : IQuery<IReadOnlyList<LocationUseDto>>;

/// <summary>LO-10: sitios ya registrados que podrían ser el mismo. Avisa; nunca fusiona.</summary>
public sealed record FindSimilarLocationsQuery(LocationLikeness Likeness) : IQuery<IReadOnlyList<LocationCandidateDto>>;

/// <summary>LO-11.</summary>
public sealed record ListLocationTypesQuery(bool IncludeInactive) : IQuery<IReadOnlyList<LocationTypeDto>>;

/// <summary>LO-01. Los valores llegan como en la URL; el manejador los valida: 400 y después 422.</summary>
public sealed record ListLocationsQuery : IQuery<LocationPageDto>
{
    public string? Search { get; init; }

    public string? LocationTypeCode { get; init; }

    public string? CountryCode { get; init; }

    public Guid? GeoPlaceId { get; init; }

    public string? Status { get; init; }

    public string? Scheme { get; init; }

    public string? IdentifierValue { get; init; }

    public Guid? ExternalSystemId { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }
}

internal sealed class GetLocationQueryHandler(ILocationReadStore store, TimeProvider clock) : IQueryHandler<GetLocationQuery, LocationDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<LocationDto>> Handle(GetLocationQuery request, CancellationToken cancellationToken)
    {
        var location = await store.GetAsync(request.LocationId, BusinessClock.Today(clock), cancellationToken).ConfigureAwait(false);
        return location is null ? Result<LocationDto>.Failure(LocationErrors.NotFound) : Result<LocationDto>.Success(location);
    }
}

internal sealed class ListLocationUsesQueryHandler(ILocationReadStore store) : IQueryHandler<ListLocationUsesQuery, IReadOnlyList<LocationUseDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<LocationUseDto>>> Handle(ListLocationUsesQuery request, CancellationToken cancellationToken)
    {
        var uses = await store.ListUsesAsync(request.LocationId, cancellationToken).ConfigureAwait(false);
        return uses is null ? Result<IReadOnlyList<LocationUseDto>>.Failure(LocationErrors.NotFound) : Result<IReadOnlyList<LocationUseDto>>.Success(uses);
    }
}

internal sealed class FindSimilarLocationsQueryHandler(ILocationReadStore store, TimeProvider clock)
    : IQueryHandler<FindSimilarLocationsQuery, IReadOnlyList<LocationCandidateDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<LocationCandidateDto>>> Handle(FindSimilarLocationsQuery request, CancellationToken cancellationToken)
    {
        var error = Check(request.Likeness);
        return error is not null
            ? Result<IReadOnlyList<LocationCandidateDto>>.Failure(error)
            : Result<IReadOnlyList<LocationCandidateDto>>.Success(
                await store.FindSimilarAsync(request.Likeness, BusinessClock.Today(clock), cancellationToken).ConfigureAwait(false));
    }

    private static string? Check(LocationLikeness l)
    {
        var hasPoint = l.Latitude is not null || l.Longitude is not null;
        (bool Invalid, string Error)[] rules =
        [
            (CountryForm.Check(l.CountryCode) is not null, PartyErrors.Validation.CountryCodeInvalid),
            (hasPoint && (l.Latitude is not { } latitude || !GeoPoint.IsLatitude(latitude)), LocationErrors.Validation.LatitudeInvalid),
            (hasPoint && (l.Longitude is not { } longitude || !GeoPoint.IsLongitude(longitude)), LocationErrors.Validation.LongitudeInvalid),
            (!hasPoint && l.Name is null && l.Line1 is null, LocationErrors.Validation.DuplicateFilterRequired),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }
}

internal sealed class ListLocationTypesQueryHandler(ILocationReadStore store) : IQueryHandler<ListLocationTypesQuery, IReadOnlyList<LocationTypeDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<LocationTypeDto>>> Handle(ListLocationTypesQuery request, CancellationToken cancellationToken)
    {
        var all = await store.ListTypesAsync(cancellationToken).ConfigureAwait(false);
        return Result<IReadOnlyList<LocationTypeDto>>.Success([.. all.Where(t => request.IncludeInactive || t.IsActive)]);
    }
}

internal sealed class ListLocationsQueryHandler(ILocationReadStore store, TimeProvider clock) : IQueryHandler<ListLocationsQuery, LocationPageDto>
{
    private const int DefaultLimit = 50;
    private const int MaxLimit = 200;
    private const int SearchMaxLength = 200;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<LocationPageDto>> Handle(ListLocationsQuery request, CancellationToken cancellationToken)
    {
        var error = CheckValues(request) ?? CheckLimits(request);
        if (error is not null)
        {
            return Result<LocationPageDto>.Failure(error);
        }

        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = request.Cursor is null ? null : OpaqueCursor.Read<LocationPosition>(request.Cursor, fingerprint);
        if (request.Cursor is not null && after?.Code is null)
        {
            return Result<LocationPageDto>.Failure(PartyListErrors.CursorInvalid);
        }

        var rows = await store.ListAsync(FilterOf(request), new LocationWindow(request.Limit ?? DefaultLimit, after), cancellationToken).ConfigureAwait(false);
        var next = rows.Last is null ? null : OpaqueCursor.Write(rows.Last, fingerprint);
        return Result<LocationPageDto>.Success(new LocationPageDto(rows.Items, next, next is not null));
    }

    private LocationFilter FilterOf(ListLocationsQuery q) => new(BusinessClock.Today(clock))
    {
        Search = q.Search?.Trim(),
        TypeCode = q.LocationTypeCode,
        CountryCode = q.CountryCode,
        GeoPlaceId = q.GeoPlaceId,
        Status = GeographyLiterals.Find<LocationStatus>(q.Status),
        Identifier = q.Scheme is null ? null : new LocationIdentifierInput(q.Scheme, q.IdentifierValue, q.ExternalSystemId).ToKey(),
    };

    private static string? CheckValues(ListLocationsQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.Status is not null && GeographyLiterals.Find<LocationStatus>(q.Status) is null, ApplicationErrors.Validation.StatusInvalid),
            (q.Search?.Trim().Length > SearchMaxLength, ApplicationErrors.Validation.SearchTooLong),
            (q.CountryCode is not null && CountryForm.Check(q.CountryCode) is not null, PartyErrors.Validation.CountryCodeInvalid),
            (q.Scheme is null != q.IdentifierValue is null, LocationErrors.Validation.IdentifierFilterIncomplete),
            (q.Scheme is not null && !LocationSchemes.All.Contains(q.Scheme), LocationErrors.Validation.SchemeInvalid),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    private static string? CheckLimits(ListLocationsQuery q)
    {
        if (q.Limit is < 1 or > MaxLimit)
        {
            return PartyListErrors.LimitOutOfRange;
        }

        // ADR-0283 D2: sin ningún filtro no se consulta el maestro entero.
        var filtered = q.GeoPlaceId is not null
            || Array.Exists([q.Search, q.LocationTypeCode, q.CountryCode, q.Status, q.Scheme], v => !string.IsNullOrWhiteSpace(v));
        return filtered ? null : PartyListErrors.FilterRequired;
    }
}

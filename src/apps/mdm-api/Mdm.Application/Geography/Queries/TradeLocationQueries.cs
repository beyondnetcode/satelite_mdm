namespace Mdm.Application.Geography.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using System.Text.RegularExpressions;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Regional;

/// <summary>TL-01. Exige el país, o el código o el nombre con 3 caracteres.</summary>
public sealed record SearchTradeLocationsQuery : IQuery<CursorPage<PlaceSummaryDto>>
{
    public string? CountryCode { get; init; }

    public string? UnLocode { get; init; }

    public string? Name { get; init; }

    public IReadOnlyList<string> Functions { get; init; } = [];

    public string? UneceStatus { get; init; }

    public bool? UsableInTradeDocuments { get; init; }

    public string? Origin { get; init; }

    public DateOnly? AsOf { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }
}

/// <summary>TL-03: un lugar que no es de comercio es un 422, no un 404.</summary>
public sealed record GetTradeLocationQuery(Guid Id) : IQuery<PlaceDto>;

/// <summary>TL-07.</summary>
public sealed record GetTradeLocationByCodeQuery(string UnLocode) : IQuery<PlaceDto>;

/// <summary>Errores de forma de TL-01.</summary>
public static class TradeLocationErrors
{
    public const string UnLocodeInvalid = "validation.un_locode_invalid";
    public const string FunctionInvalid = "validation.trade_function_invalid";
    public const string UneceStatusInvalid = "validation.unece_status_invalid";
    public const string UsableInvalid = "validation.usable_in_trade_documents_invalid";
    public const string IncludeSitesInvalid = "validation.include_sites_invalid";
    public const string OriginInvalid = "validation.trade_origin_invalid";
}

internal sealed partial class SearchTradeLocationsQueryHandler(ITradeLocationReadStore store, TimeProvider clock)
    : IQueryHandler<SearchTradeLocationsQuery, CursorPage<PlaceSummaryDto>>
{
    private const int MinText = 3;

    [GeneratedRegex("^[A-Z]{2}[A-Z2-9]{0,3}$", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex CodePrefix();

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<CursorPage<PlaceSummaryDto>>> Handle(SearchTradeLocationsQuery request, CancellationToken cancellationToken)
    {
        if ((CheckText(request) ?? CheckLiterals(request) ?? CheckLimits(request)) is { } error)
        {
            return Result<CursorPage<PlaceSummaryDto>>.Failure(error);
        }

        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = CursorLists.Resume<PlacePosition>(request.Cursor, fingerprint);
        if (after.IsFailure || after.Value is { Key: null })
        {
            return Result<CursorPage<PlaceSummaryDto>>.Failure(PartyListErrors.CursorInvalid);
        }

        var filter = new TradeLocationFilter(request.AsOf ?? BusinessClock.Today(clock))
        {
            CountryCode = request.CountryCode,
            CodePrefix = request.UnLocode,
            Name = request.Name is null ? null : GeographyText.NormalizeName(request.Name),
            Functions = [.. request.Functions.Select(f => GeographyLiterals.Find<TradeFunction>(f)!)],
            UneceStatus = GeographyLiterals.Find<UneceStatus>(request.UneceStatus),
            IsUsable = request.UsableInTradeDocuments,
            Origin = GeographyLiterals.Find<TradeOrigin>(request.Origin),
        };
        var rows = await store.SearchAsync(filter, CursorLists.SliceOf(after.Value, request.Limit), cancellationToken).ConfigureAwait(false);
        var next = rows.Last is null ? null : OpaqueCursor.Write(rows.Last, fingerprint);
        return Result<CursorPage<PlaceSummaryDto>>.Success(new CursorPage<PlaceSummaryDto>(rows.Items, next));
    }

    private static string? CheckText(SearchTradeLocationsQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.CountryCode is not null && CountryCode.Find(q.CountryCode) is null, PartyErrors.Validation.CountryCodeInvalid),
            (q.UnLocode is not null && !CodePrefix().IsMatch(q.UnLocode), TradeLocationErrors.UnLocodeInvalid),
            (q.Name is not null && GeographyText.NormalizeName(q.Name).Length is < 2 or > 100, PlaceQueryErrors.NameLength),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    private static string? CheckLiterals(SearchTradeLocationsQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.Functions.Any(f => GeographyLiterals.Find<TradeFunction>(f) is null), TradeLocationErrors.FunctionInvalid),
            (q.UneceStatus is not null && GeographyLiterals.Find<UneceStatus>(q.UneceStatus) is null, TradeLocationErrors.UneceStatusInvalid),
            (q.Origin is not null && GeographyLiterals.Find<TradeOrigin>(q.Origin) is null, TradeLocationErrors.OriginInvalid),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    private static string? CheckLimits(SearchTradeLocationsQuery q)
    {
        var filtered = q.CountryCode is not null || q.UnLocode?.Length >= MinText || q.Name?.Trim().Length >= MinText;
        return CursorLists.CheckLimit(q.Limit) ?? (filtered ? null : PartyListErrors.FilterRequired);
    }
}

internal sealed class GetTradeLocationQueryHandler(IPlaceReadStore places, TimeProvider clock) : IQueryHandler<GetTradeLocationQuery, PlaceDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PlaceDto>> Handle(GetTradeLocationQuery request, CancellationToken cancellationToken)
    {
        var place = await places.GetAsync(new PlaceLookup(request.Id, BusinessClock.Today(clock), Full: false), cancellationToken).ConfigureAwait(false);
        if (place is null)
        {
            return Result<PlaceDto>.Failure(DomainErrors.Geography.PlaceNotFound);
        }

        return place.TradeLocation is null ? Result<PlaceDto>.Failure(DomainErrors.Geography.NotTradeLocation) : Result<PlaceDto>.Success(place);
    }
}

internal sealed class GetTradeLocationByCodeQueryHandler(ITradeLocationReadStore store, IPlaceReadStore places, TimeProvider clock)
    : IQueryHandler<GetTradeLocationByCodeQuery, PlaceDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PlaceDto>> Handle(GetTradeLocationByCodeQuery request, CancellationToken cancellationToken)
    {
        var id = await store.FindByCodeAsync(GeographyText.NormalizeCode(request.UnLocode), cancellationToken).ConfigureAwait(false);
        var place = id is { } found
            ? await places.GetAsync(new PlaceLookup(found, BusinessClock.Today(clock), Full: false), cancellationToken).ConfigureAwait(false)
            : null;
        return place is null ? Result<PlaceDto>.Failure(DomainErrors.Geography.PlaceNotFound) : Result<PlaceDto>.Success(place);
    }
}

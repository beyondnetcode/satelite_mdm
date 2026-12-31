namespace Mdm.Application.Geography.Imports.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Imports.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Kernel;

/// <summary>IM-01. Exige la fuente o el estado.</summary>
public sealed record ListGeoImportsQuery(string? SourceCode, string? Status, int? Limit, string? Cursor) : IQuery<CursorPage<GeoImportDto>>;

/// <summary>IM-03.</summary>
public sealed record GetGeoImportQuery(Guid Id) : IQuery<GeoImportDto>;

/// <summary>IM-04.</summary>
public sealed record ListImportDiffsQuery(Guid ImportId) : IQuery<CursorPage<ImportDiffDto>>
{
    public string? Kind { get; init; }

    public bool? RequiresDecision { get; init; }

    public string? Decision { get; init; }

    public string? ApplyStatus { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }
}

/// <summary>Página por cursor, sin total.</summary>
public sealed record CursorPage<T>(IReadOnlyList<T> Items, string? NextCursor);

/// <summary>Errores de forma de las importaciones.</summary>
public static class GeoImportValidation
{
    public const string FileRequired = "validation.file_required";
    public const string MetadataRequired = "validation.import_metadata_invalid";
    public const string SourceCodeInvalid = DomainErrors.Validation.SourceCodeInvalid;
    public const string SourceVersionInvalid = DomainErrors.Validation.SourceVersionInvalid;
    public const string CutoffDateInvalid = "validation.data_cutoff_date_invalid";
    public const string FormatInvalid = "validation.format_invalid";
    public const string DecisionsCountInvalid = "validation.decisions_count_invalid";
    public const string DecisionInvalid = "validation.decision_invalid";
    public const string ReasonRequired = DomainErrors.Validation.ReasonRequired;
    public const string KindInvalid = "validation.diff_kind_invalid";
    public const string RequiresDecisionInvalid = "validation.requires_decision_invalid";
    public const string ApplyStatusInvalid = "validation.apply_status_invalid";
}

/// <summary>Lo común de las listas por cursor de Geografía.</summary>
internal static class CursorLists
{
    private const int DefaultLimit = 50;
    private const int MaxLimit = 200;

    public static string? CheckLimit(int? limit) => limit is < 1 or > MaxLimit ? PartyListErrors.LimitOutOfRange : null;

    public static StoreSlice<TPosition> SliceOf<TPosition>(TPosition? after, int? limit)
        where TPosition : class => new(after, limit ?? DefaultLimit);

    /// <summary>Falla si el cursor no es de estos filtros; sin cursor, empieza por el principio.</summary>
    public static Result<TPosition?> Resume<TPosition>(string? cursor, string fingerprint)
        where TPosition : class
    {
        if (cursor is null)
        {
            return Result<TPosition?>.Success(null);
        }

        var after = OpaqueCursor.Read<TPosition>(cursor, fingerprint);
        return after is null ? Result<TPosition?>.Failure(PartyListErrors.CursorInvalid) : Result<TPosition?>.Success(after);
    }

    public static CursorPage<TItem> PageOf<TItem, TPosition>(StorePage<TItem, TPosition> page, string fingerprint)
        where TPosition : class =>
        new(page.Items, page.Last is null ? null : OpaqueCursor.Write(page.Last, fingerprint));
}

internal sealed class ListGeoImportsQueryHandler(IGeoImportReadStore store) : IQueryHandler<ListGeoImportsQuery, CursorPage<GeoImportDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<CursorPage<GeoImportDto>>> Handle(ListGeoImportsQuery request, CancellationToken cancellationToken)
    {
        var status = GeographyLiterals.Find<ImportStatus>(request.Status);
        if (Check(request, status) is { } error)
        {
            return Result<CursorPage<GeoImportDto>>.Failure(error);
        }

        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = CursorLists.Resume<PlacePosition>(request.Cursor, fingerprint);
        if (after.IsFailure || !IsInstant(after.Value))
        {
            return Result<CursorPage<GeoImportDto>>.Failure(PartyListErrors.CursorInvalid);
        }

        var page = await store.ListAsync(
            new GeoImportFilter(request.SourceCode, status), CursorLists.SliceOf(after.Value, request.Limit), cancellationToken).ConfigureAwait(false);
        return Result<CursorPage<GeoImportDto>>.Success(CursorLists.PageOf(page, fingerprint));
    }

    private static bool IsInstant(PlacePosition? position) => position is null || PartySortKeys.TryInstant(position.Key, out _);

    private static string? Check(ListGeoImportsQuery q, ImportStatus? status)
    {
        if (q.Status is not null && status is null)
        {
            return ApplicationErrors.Validation.StatusInvalid;
        }

        return CursorLists.CheckLimit(q.Limit) ?? (q.SourceCode is null && status is null ? PartyListErrors.FilterRequired : null);
    }
}

internal sealed class GetGeoImportQueryHandler(IGeoImportReadStore store) : IQueryHandler<GetGeoImportQuery, GeoImportDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeoImportDto>> Handle(GetGeoImportQuery request, CancellationToken cancellationToken)
    {
        var import = await store.GetAsync(request.Id, cancellationToken).ConfigureAwait(false);
        return import is null ? Result<GeoImportDto>.Failure(GeoImportErrors.NotFound) : Result<GeoImportDto>.Success(import);
    }
}

internal sealed class ListImportDiffsQueryHandler(IGeoImportReadStore store) : IQueryHandler<ListImportDiffsQuery, CursorPage<ImportDiffDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<CursorPage<ImportDiffDto>>> Handle(ListImportDiffsQuery request, CancellationToken cancellationToken)
    {
        if (Check(request) is { } error)
        {
            return Result<CursorPage<ImportDiffDto>>.Failure(error);
        }

        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = CursorLists.Resume<DiffPosition>(request.Cursor, fingerprint);
        if (after.IsFailure || after.Value is { Id: null })
        {
            return Result<CursorPage<ImportDiffDto>>.Failure(PartyListErrors.CursorInvalid);
        }

        if (await store.GetAsync(request.ImportId, cancellationToken).ConfigureAwait(false) is null)
        {
            return Result<CursorPage<ImportDiffDto>>.Failure(GeoImportErrors.NotFound);
        }

        var filter = new ImportDiffFilter(request.ImportId)
        {
            Kind = GeographyLiterals.Find<DiffKind>(request.Kind),
            RequiresDecision = request.RequiresDecision,
            Decision = GeographyLiterals.Find<DiffDecision>(request.Decision),
            ApplyStatus = GeographyLiterals.Find<DiffApplyStatus>(request.ApplyStatus),
        };
        var page = await store.ListDiffsAsync(filter, CursorLists.SliceOf(after.Value, request.Limit), cancellationToken).ConfigureAwait(false);
        return Result<CursorPage<ImportDiffDto>>.Success(CursorLists.PageOf(page, fingerprint));
    }

    private static string? Check(ListImportDiffsQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.Kind is not null && GeographyLiterals.Find<DiffKind>(q.Kind) is null, GeoImportValidation.KindInvalid),
            (q.Decision is not null && GeographyLiterals.Find<DiffDecision>(q.Decision) is null, GeoImportValidation.DecisionInvalid),
            (q.ApplyStatus is not null && GeographyLiterals.Find<DiffApplyStatus>(q.ApplyStatus) is null, GeoImportValidation.ApplyStatusInvalid),
        ];
        return Array.Find(rules, r => r.Invalid).Error ?? CursorLists.CheckLimit(q.Limit);
    }
}

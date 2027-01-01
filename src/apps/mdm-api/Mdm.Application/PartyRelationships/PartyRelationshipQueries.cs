namespace Mdm.Application.PartyRelationships;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.PartyRelationships;

/// <summary>Una relación (R-01 y R-03), con el código y la razón social de sus dos extremos.</summary>
public sealed record PartyRelationshipDto(Guid Id, Guid FromPartyId, Guid ToPartyId, string KindCode)
{
    public required PartyLabelDto FromParty { get; init; }

    public required PartyLabelDto ToParty { get; init; }

    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public bool IsCurrent { get; init; }

    public required string Status { get; init; }

    public long Version { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }

    public required string CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Página por cursor o, en la forma obsoleta, por desplazamiento con total.</summary>
public sealed record PartyRelationshipPageDto(IReadOnlyList<PartyRelationshipDto> Items, string? NextCursor, bool HasMore)
{
    public int? TotalCount { get; init; }
}

/// <summary>Puerto de lectura de las relaciones. Solo ve las del tenant de la petición (ADR-0010).</summary>
public interface IPartyRelationshipReadStore
{
    Task<PartyRelationshipDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct);

    /// <summary>Por orden de alta.</summary>
    Task<RelationshipRows> ListAsync(RelationshipFilter filter, RelationshipWindow window, CancellationToken ct);
}

/// <summary>Filtros de R-01. <c>PartyId</c>, en cualquiera de los dos extremos.</summary>
public sealed record RelationshipFilter(DateOnly Today)
{
    public Guid? PartyId { get; init; }

    public Guid? FromPartyId { get; init; }

    public Guid? ToPartyId { get; init; }

    public string? KindCode { get; init; }

    public bool CurrentOnly { get; init; }
}

/// <summary>Última fila vista: su alta, como texto, y su id.</summary>
public sealed record RelationshipPosition(string Key, Guid Id);

/// <summary>Qué tramo se lee: tras una posición o saltando filas.</summary>
public sealed record RelationshipWindow(int Take, RelationshipPosition? After = null, int Skip = 0, bool WithTotal = false);

/// <summary>Filas leídas y la posición de la última, si hay más.</summary>
public sealed record RelationshipRows(IReadOnlyList<PartyRelationshipDto> Items, RelationshipPosition? Last, int? TotalCount);

/// <summary>R-01. Con <c>limit</c> o <c>cursor</c>, por cursor; si no, por desplazamiento (obsoleto).</summary>
public sealed record ListPartyRelationshipsQuery : IQuery<PartyRelationshipPageDto>
{
    public const int DefaultPageSize = 20;

    public Guid? PartyId { get; init; }

    public Guid? FromPartyId { get; init; }

    public Guid? ToPartyId { get; init; }

    public string? KindCode { get; init; }

    public bool CurrentOnly { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }

    public int? Page { get; init; }

    public int? PageSize { get; init; }

    public bool ByCursor => Limit is not null || Cursor is not null;
}

/// <summary>R-03.</summary>
public sealed record GetPartyRelationshipQuery(Guid RelationshipId) : IQuery<PartyRelationshipDto>;

internal sealed class GetPartyRelationshipQueryHandler(IPartyRelationshipReadStore store, BusinessClock clock)
    : IQueryHandler<GetPartyRelationshipQuery, PartyRelationshipDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PartyRelationshipDto>> Handle(GetPartyRelationshipQuery request, CancellationToken cancellationToken)
    {
        var found = await store.GetAsync(request.RelationshipId, clock.Today, cancellationToken).ConfigureAwait(false);
        return found is null ? Result<PartyRelationshipDto>.Failure(PartyRelationshipErrors.NotFound) : Result<PartyRelationshipDto>.Success(found);
    }
}

internal sealed class ListPartyRelationshipsQueryHandler(IPartyRelationshipReadStore store, BusinessClock clock)
    : IQueryHandler<ListPartyRelationshipsQuery, PartyRelationshipPageDto>
{
    private const int DefaultLimit = 50;
    private const int MaxPageSize = 100;
    private const int MaxOffsetDepth = 10_000;

    private static readonly string[] RequiredFilters = ["partyId", "fromPartyId", "toPartyId", "kindCode"];

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PartyRelationshipPageDto>> Handle(ListPartyRelationshipsQuery request, CancellationToken cancellationToken)
    {
        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = request.Cursor is null ? null : OpaqueCursor.Read<RelationshipPosition>(request.Cursor, fingerprint);
        if (Check(request, after) is { } failure)
        {
            return Result<PartyRelationshipPageDto>.Failure(failure);
        }

        var size = request.PageSize ?? ListPartyRelationshipsQuery.DefaultPageSize;
        var window = request.ByCursor
            ? new RelationshipWindow(request.Limit ?? DefaultLimit, after)
            : new RelationshipWindow(size, Skip: ((request.Page ?? 1) - 1) * size, WithTotal: true);
        var filter = new RelationshipFilter(clock.Today)
        {
            PartyId = request.PartyId,
            FromPartyId = request.FromPartyId,
            ToPartyId = request.ToPartyId,
            KindCode = request.KindCode,
            CurrentOnly = request.CurrentOnly,
        };
        var rows = await store.ListAsync(filter, window, cancellationToken).ConfigureAwait(false);
        var next = rows.Last is null || !request.ByCursor ? null : OpaqueCursor.Write(rows.Last, fingerprint);
        return Result<PartyRelationshipPageDto>.Success(new PartyRelationshipPageDto(rows.Items, next, next is not null) { TotalCount = rows.TotalCount });
    }

    /// <summary>Forma (400) y, después, filtro mínimo y límite (422).</summary>
    private static Result? Check(ListPartyRelationshipsQuery q, RelationshipPosition? after)
    {
        var isUnreadable = q.Cursor is not null && (after is null || !PartySortKeys.TryInstant(after.Key, out _));
        if ((CheckOffset(q) ?? (isUnreadable ? PartyListErrors.CursorInvalid : null)) is { } invalid)
        {
            return Result.Failure(invalid);
        }

        // Pedir solo las vigentes no acota.
        return ListingRules.CheckBounds([q.PartyId, q.FromPartyId, q.ToPartyId, q.KindCode], RequiredFilters, q.Limit);
    }

    private static string? CheckOffset(ListPartyRelationshipsQuery q)
    {
        if (q.Page is null && q.PageSize is null)
        {
            return null;
        }

        if (q.ByCursor)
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

        return (long)(q.Page ?? 1) * (q.PageSize ?? ListPartyRelationshipsQuery.DefaultPageSize) > MaxOffsetDepth ? PartyListErrors.PageTooDeep : null;
    }
}

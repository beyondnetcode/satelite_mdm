namespace Mdm.Application.ExternalReferences;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Services;

/// <summary>Una referencia del servicio (S-22) y lo común con las de un socio.</summary>
public record ServiceReferenceDto(Guid Id, string SystemCode, string? SystemInstance, string ExternalObjectType, string ExternalKey)
{
    public required string MdmObjectType { get; init; }

    public Guid MdmObjectId { get; init; }

    public required string SyncStatus { get; init; }

    /// <summary>La última versión que confirmó el otro sistema. Nula: MDM aún no le envía nada.</summary>
    public long? LastSyncedVersion { get; init; }

    /// <summary>¿Casa hoy con el catálogo? Se calcula al leer; no exige que el sistema siga activo.</summary>
    public bool Reconciled { get; init; }

    public long Version { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }

    public required string CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Una referencia de un socio, de una sede o de un rol (X-01 y X-03), con su socio.</summary>
public sealed record ExternalReferenceDto(Guid Id, string SystemCode, string? SystemInstance, string ExternalObjectType, string ExternalKey)
    : ServiceReferenceDto(Id, SystemCode, SystemInstance, ExternalObjectType, ExternalKey)
{
    public Guid PartyId { get; init; }
}

/// <summary>Página por cursor o, en la forma obsoleta, por desplazamiento con total.</summary>
public sealed record ExternalReferencePageDto(IReadOnlyList<ExternalReferenceDto> Items, string? NextCursor, bool HasMore)
{
    public int? TotalCount { get; init; }
}

/// <summary>
/// Puerto de lectura de las referencias. Solo ve las del tenant de la petición (ADR-0010). Las de un servicio salen solo con él: piden otro
/// permiso.
/// </summary>
public interface IExternalReferenceReadStore
{
    /// <summary>La de un socio, una sede o un rol; nula si no existe o es de un servicio.</summary>
    Task<ExternalReferenceDto?> GetAsync(Guid id, CancellationToken ct);

    /// <summary>Las de socios, sedes y roles, por orden de alta.</summary>
    Task<ReferenceRows> ListAsync(ReferenceFilter filter, ReferenceWindow window, CancellationToken ct);

    /// <summary>Las del servicio, también las desvinculadas, por orden de alta; nulas si el servicio no existe.</summary>
    Task<IReadOnlyList<ServiceReferenceDto>?> ListOfServiceAsync(Guid serviceId, CancellationToken ct);
}

/// <summary>Filtros de X-01. <c>PartyId</c> trae también las de sus sedes y sus roles.</summary>
public sealed record ReferenceFilter
{
    public ExternalObjectKinds? ObjectKind { get; init; }

    public Guid? ObjectId { get; init; }

    public Guid? PartyId { get; init; }

    public string? SystemCode { get; init; }

    public string? SystemInstance { get; init; }

    public string? ExternalObjectType { get; init; }

    public string? ExternalKey { get; init; }

    public SyncStatus? Status { get; init; }

    public bool? Reconciled { get; init; }
}

/// <summary>Última fila vista: su alta, como texto, y su id.</summary>
public sealed record ReferencePosition(string Key, Guid Id);

/// <summary>Qué tramo se lee: tras una posición o saltando filas.</summary>
public sealed record ReferenceWindow(int Take, ReferencePosition? After = null, int Skip = 0, bool WithTotal = false);

/// <summary>Filas leídas y la posición de la última, si hay más.</summary>
public sealed record ReferenceRows(IReadOnlyList<ExternalReferenceDto> Items, ReferencePosition? Last, int? TotalCount);

/// <summary>X-01. Con <c>limit</c> o <c>cursor</c>, por cursor; si no, por desplazamiento (obsoleto).</summary>
public sealed record ListExternalReferencesQuery : IQuery<ExternalReferencePageDto>
{
    public const int DefaultPageSize = ListingRules.DefaultPageSize;

    /// <summary>PARTY, ESTABLISHMENT o PARTY_ROLE, ya comprobado.</summary>
    public string? MdmObjectType { get; init; }

    public Guid? MdmObjectId { get; init; }

    public Guid? PartyId { get; init; }

    public string? SystemCode { get; init; }

    public string? SystemInstance { get; init; }

    public string? ExternalObjectType { get; init; }

    public string? ExternalKey { get; init; }

    /// <summary>El nombre de un <see cref="Mdm.Domain.ExternalReferences.SyncStatus"/>, ya comprobado.</summary>
    public string? SyncStatus { get; init; }

    public bool? Reconciled { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }

    public int? Page { get; init; }

    public int? PageSize { get; init; }

    public bool ByCursor => Limit is not null || Cursor is not null;

    internal ReferenceFilter ToFilter() => new()
    {
        ObjectKind = MdmObjectType is null ? null : ExternalObjectKindNames.Parse([MdmObjectType]),
        ObjectId = MdmObjectId,
        PartyId = PartyId,
        SystemCode = SystemCode,
        SystemInstance = SystemInstance,
        ExternalObjectType = ExternalObjectType,
        ExternalKey = ExternalKey,
        Status = Mdm.Domain.ExternalReferences.SyncStatus.Find(SyncStatus),
        Reconciled = Reconciled,
    };
}

/// <summary>X-03.</summary>
public sealed record GetExternalReferenceQuery(Guid ReferenceId) : IQuery<ExternalReferenceDto>;

/// <summary>S-22.</summary>
public sealed record ListServiceReferencesQuery(Guid ServiceId) : IQuery<IReadOnlyList<ServiceReferenceDto>>;

internal sealed class GetExternalReferenceQueryHandler(IExternalReferenceReadStore store) : IQueryHandler<GetExternalReferenceQuery, ExternalReferenceDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ExternalReferenceDto>> Handle(GetExternalReferenceQuery request, CancellationToken cancellationToken)
    {
        var found = await store.GetAsync(request.ReferenceId, cancellationToken).ConfigureAwait(false);
        return found is null ? Result<ExternalReferenceDto>.Failure(ExternalReferenceErrors.NotFound) : Result<ExternalReferenceDto>.Success(found);
    }
}

internal sealed class ListServiceReferencesQueryHandler(IExternalReferenceReadStore store)
    : IQueryHandler<ListServiceReferencesQuery, IReadOnlyList<ServiceReferenceDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<ServiceReferenceDto>>> Handle(ListServiceReferencesQuery request, CancellationToken cancellationToken)
    {
        var found = await store.ListOfServiceAsync(request.ServiceId, cancellationToken).ConfigureAwait(false);
        return found is null
            ? Result<IReadOnlyList<ServiceReferenceDto>>.Failure(ServiceErrors.NotFound)
            : Result<IReadOnlyList<ServiceReferenceDto>>.Success(found);
    }
}

internal sealed class ListExternalReferencesQueryHandler(IExternalReferenceReadStore store) : IQueryHandler<ListExternalReferencesQuery, ExternalReferencePageDto>
{
    private const int DefaultLimit = 50;

    private static readonly string[] RequiredFilters = ["mdmObjectId", "partyId", "systemCode", "externalKey", "syncStatus", "reconciled"];

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ExternalReferencePageDto>> Handle(ListExternalReferencesQuery request, CancellationToken cancellationToken)
    {
        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = request.Cursor is null ? null : OpaqueCursor.Read<ReferencePosition>(request.Cursor, fingerprint);
        if (Check(request, after) is { } failure)
        {
            return Result<ExternalReferencePageDto>.Failure(failure);
        }

        var size = request.PageSize ?? ListExternalReferencesQuery.DefaultPageSize;
        var window = request.ByCursor
            ? new ReferenceWindow(request.Limit ?? DefaultLimit, after)
            : new ReferenceWindow(size, Skip: ((request.Page ?? 1) - 1) * size, WithTotal: true);
        var rows = await store.ListAsync(request.ToFilter(), window, cancellationToken).ConfigureAwait(false);
        var next = rows.Last is null || !request.ByCursor ? null : OpaqueCursor.Write(rows.Last, fingerprint);
        return Result<ExternalReferencePageDto>.Success(new ExternalReferencePageDto(rows.Items, next, next is not null) { TotalCount = rows.TotalCount });
    }

    /// <summary>Forma (400) y, después, filtro mínimo y límite (422). La instancia y el tipo externo solo refinan.</summary>
    private static Result? Check(ListExternalReferencesQuery q, ReferencePosition? after)
    {
        var isUnreadable = q.Cursor is not null && (after is null || !PartySortKeys.TryInstant(after.Key, out _));
        var invalid = ListingRules.CheckOffset(q.Page, q.PageSize, q.ByCursor)
            ?? (isUnreadable ? PartyListErrors.CursorInvalid : null)
            ?? (q.MdmObjectId is not null && q.MdmObjectType is null ? ExternalReferenceErrors.Validation.MdmObjectFilterIncomplete : null);
        return invalid is null
            ? ListingRules.CheckBounds([q.MdmObjectId, q.PartyId, q.SystemCode, q.ExternalKey, q.SyncStatus, q.Reconciled], RequiredFilters, q.Limit)
            : Result.Failure(invalid);
    }
}

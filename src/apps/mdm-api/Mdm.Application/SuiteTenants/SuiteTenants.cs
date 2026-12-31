namespace Mdm.Application.SuiteTenants;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;

/// <summary>
/// Un tenant de la suite, tal como lo publica SSM (D-082). Solo lectura: MDM no lo crea ni lo cambia. <c>Id</c> es su identificador
/// en SSM, el del portador.
/// </summary>
public sealed record SuiteTenantDto(Guid Id, string Code, string Name)
{
    /// <summary><c>INTERNAL</c> o <c>EXTERNAL</c>.</summary>
    public string Type { get; init; } = string.Empty;

    /// <summary><c>TRIAL</c>, <c>ACTIVE</c>, <c>SUSPENDED</c>, <c>CANCELLED</c> o <c>DELETED</c>.</summary>
    public string Status { get; init; } = string.Empty;

    /// <summary>¿Tiene MDM contratado?</summary>
    public bool HasMdm { get; init; }

    /// <summary>¿Es el tenant de la petición? Solo en ese se elige la empresa (P-33).</summary>
    public bool IsOwn { get; init; }

    public SuiteTenantRegionDto? Region { get; init; }

    /// <summary>Cuándo llegó a MDM su último estado.</summary>
    public DateTimeOffset SyncedAt { get; init; }
}

/// <summary>La configuración regional que el tenant eligió en SSM.</summary>
public sealed record SuiteTenantRegionDto(string CountryCode, string CurrencyCode, string TimeZone);

public sealed record SuiteTenantPageDto(IReadOnlyList<SuiteTenantDto> Items, string? NextCursor, bool HasMore);

/// <summary>Última fila de una página, en el orden del listado.</summary>
public sealed record SuiteTenantPosition(string Code, Guid Id);

public sealed record SuiteTenantFilter(string? Search, string? Status, int Take, SuiteTenantPosition? After);

public sealed record SuiteTenantRows(IReadOnlyList<SuiteTenantDto> Items, SuiteTenantPosition? Last);

/// <summary>
/// Lectura de los tenants de la suite que puede ver el de la petición: el interno, todos; un cliente, solo el suyo. La proyección no
/// lleva el filtro global por tenant, así que esa regla la aplica la implementación en las dos lecturas.
/// </summary>
public interface ISuiteTenantReadStore
{
    Task<SuiteTenantRows> ListAsync(SuiteTenantFilter filter, CancellationToken ct);

    /// <summary>Nulo si no existe o si quien pide no puede verlo: no se distinguen.</summary>
    Task<SuiteTenantDto?> GetAsync(Guid tenantId, CancellationToken ct);
}

/// <summary>P-35. Sin <c>Status</c>, todos menos los eliminados.</summary>
public sealed record ListSuiteTenantsQuery(string? Search, string? Status, int? Limit, string? Cursor) : IQuery<SuiteTenantPageDto>;

/// <summary>P-36.</summary>
public sealed record GetSuiteTenantQuery(Guid TenantId) : IQuery<SuiteTenantDto>;

internal sealed class ListSuiteTenantsQueryHandler(ISuiteTenantReadStore store) : IQueryHandler<ListSuiteTenantsQuery, SuiteTenantPageDto>
{
    private const int DefaultLimit = 50;
    private const int MaxLimit = 200;
    private const int SearchMaxLength = 200;

    private static readonly string[] Statuses = ["TRIAL", "ACTIVE", "SUSPENDED", "CANCELLED", "DELETED"];

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<SuiteTenantPageDto>> Handle(ListSuiteTenantsQuery request, CancellationToken cancellationToken)
    {
        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = request.Cursor is null ? null : OpaqueCursor.Read<SuiteTenantPosition>(request.Cursor, fingerprint);
        var error = CheckValues(request) ?? (request.Cursor is not null && after?.Code is null ? PartyListErrors.CursorInvalid : null);
        if (error is not null)
        {
            return Result<SuiteTenantPageDto>.Failure(error);
        }

        var filter = new SuiteTenantFilter(request.Search?.Trim(), request.Status, request.Limit ?? DefaultLimit, after);
        var rows = await store.ListAsync(filter, cancellationToken).ConfigureAwait(false);
        var next = rows.Last is null ? null : OpaqueCursor.Write(rows.Last, fingerprint);
        return Result<SuiteTenantPageDto>.Success(new SuiteTenantPageDto(rows.Items, next, next is not null));
    }

    private static string? CheckValues(ListSuiteTenantsQuery q)
    {
        (bool Invalid, string Error)[] rules =
        [
            (q.Status is not null && !Statuses.Contains(q.Status), ApplicationErrors.Validation.StatusInvalid),
            (q.Search?.Trim().Length > SearchMaxLength, ApplicationErrors.Validation.SearchTooLong),
            (q.Limit is < 1 or > MaxLimit, PartyListErrors.LimitOutOfRange),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }
}

internal sealed class GetSuiteTenantQueryHandler(ISuiteTenantReadStore store) : IQueryHandler<GetSuiteTenantQuery, SuiteTenantDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<SuiteTenantDto>> Handle(GetSuiteTenantQuery request, CancellationToken cancellationToken)
    {
        var tenant = await store.GetAsync(request.TenantId, cancellationToken).ConfigureAwait(false);
        return tenant is null ? Result<SuiteTenantDto>.Failure(DomainErrors.Tenant.SuiteTenantNotFound) : Result<SuiteTenantDto>.Success(tenant);
    }
}

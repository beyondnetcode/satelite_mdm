namespace Mdm.Application.Services.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Services.Abstractions;
using Mdm.Application.Services.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Services;

/// <summary>S-03.</summary>
public sealed record GetServiceQuery(Guid ServiceId) : IQuery<ServiceDto>;

/// <summary>S-21: el historial, del más reciente al más antiguo.</summary>
public sealed record ListServiceHistoryQuery(Guid ServiceId, int? Limit, string? Cursor) : IQuery<ServiceHistoryPageDto>;

internal sealed class GetServiceQueryHandler(IServiceReadStore store, BusinessClock clock) : IQueryHandler<GetServiceQuery, ServiceDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ServiceDto>> Handle(GetServiceQuery request, CancellationToken cancellationToken)
    {
        var service = await store.GetAsync(request.ServiceId, clock.Today, cancellationToken).ConfigureAwait(false);
        return service is null ? Result<ServiceDto>.Failure(ServiceErrors.NotFound) : Result<ServiceDto>.Success(service);
    }
}

internal sealed class ListServiceHistoryQueryHandler(IServiceReadStore store) : IQueryHandler<ListServiceHistoryQuery, ServiceHistoryPageDto>
{
    private const int DefaultLimit = 50;
    private const int MaxLimit = 200;

    private sealed record Position(long Version);

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ServiceHistoryPageDto>> Handle(ListServiceHistoryQuery request, CancellationToken cancellationToken)
    {
        // Un cursor de otro servicio no vale en este.
        var fingerprint = OpaqueCursor.FingerprintOf(request.ServiceId);
        var after = request.Cursor is null ? new Position(long.MaxValue) : OpaqueCursor.Read<Position>(request.Cursor, fingerprint);
        if (after is not { Version: > 0 })
        {
            return Result<ServiceHistoryPageDto>.Failure(PartyListErrors.CursorInvalid);
        }

        var limit = request.Limit ?? DefaultLimit;
        if (limit is < 1 or > MaxLimit)
        {
            return Result<ServiceHistoryPageDto>.Failure(PartyListErrors.LimitOutOfRange);
        }

        // Una fila de más dice si hay otra página.
        var rows = await store.ListHistoryAsync(request.ServiceId, (after.Version, limit + 1), cancellationToken).ConfigureAwait(false);
        if (rows is null)
        {
            return Result<ServiceHistoryPageDto>.Failure(ServiceErrors.NotFound);
        }

        var items = rows.Take(limit).ToList();
        var next = rows.Count > limit ? OpaqueCursor.Write(new Position(items[^1].Version), fingerprint) : null;
        return Result<ServiceHistoryPageDto>.Success(new ServiceHistoryPageDto(items, next, next is not null));
    }
}

namespace Mdm.Application.ExternalSystems.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common.Aop;
using Mdm.Application.ExternalSystems.Abstractions;
using Mdm.Application.ExternalSystems.DTOs;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;

/// <summary>C-09.</summary>
public sealed record ListExternalSystemsQuery(bool IncludeInactive) : IQuery<IReadOnlyList<ExternalSystemDto>>;

/// <summary>C-35.</summary>
public sealed record GetExternalSystemQuery(string Code) : IQuery<ExternalSystemDto>;

internal sealed class ListExternalSystemsQueryHandler(IExternalSystemReadStore store) : IQueryHandler<ListExternalSystemsQuery, IReadOnlyList<ExternalSystemDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<ExternalSystemDto>>> Handle(ListExternalSystemsQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<ExternalSystemDto>>.Success(await store.ListAsync(request.IncludeInactive, cancellationToken).ConfigureAwait(false));
}

internal sealed class GetExternalSystemQueryHandler(IExternalSystemReadStore store) : IQueryHandler<GetExternalSystemQuery, ExternalSystemDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<ExternalSystemDto>> Handle(GetExternalSystemQuery request, CancellationToken cancellationToken)
    {
        var system = await store.GetAsync(request.Code, cancellationToken).ConfigureAwait(false);
        return system is null ? Result<ExternalSystemDto>.Failure(ExternalSystemErrors.NotFound) : Result<ExternalSystemDto>.Success(system);
    }
}

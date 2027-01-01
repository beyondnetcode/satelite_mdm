namespace Mdm.Application.Geography.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Domain.Kernel;

/// <summary>SL-01. Las fuentes a las que se puede atribuir un dato que se registra a mano.</summary>
public sealed record ListSourcesQuery : IQuery<IReadOnlyList<SourceDto>>;

internal sealed class ListSourcesQueryHandler(IPlaceReadStore store) : IQueryHandler<ListSourcesQuery, IReadOnlyList<SourceDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<SourceDto>>> Handle(ListSourcesQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<SourceDto>>.Success(await store.ListSourcesAsync(cancellationToken).ConfigureAwait(false));
}

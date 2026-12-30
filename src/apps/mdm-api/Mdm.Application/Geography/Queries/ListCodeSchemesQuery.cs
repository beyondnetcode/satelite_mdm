namespace Mdm.Application.Geography.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;

/// <summary>SC-01. Con país, los suyos y los de todos los países; con <c>AppliesTo</c>, los que identifican ese tipo de lugar.</summary>
public sealed record ListCodeSchemesQuery(string? CountryCode, string? AppliesTo, bool IncludeInactive) : IQuery<IReadOnlyList<CodeSchemeDto>>;

internal sealed class ListCodeSchemesQueryHandler(IPlaceReadStore store) : IQueryHandler<ListCodeSchemesQuery, IReadOnlyList<CodeSchemeDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<CodeSchemeDto>>> Handle(ListCodeSchemesQuery request, CancellationToken cancellationToken)
    {
        if (request.AppliesTo is not null && GeographyLiterals.Find<PlaceType>(request.AppliesTo) is null)
        {
            return Result<IReadOnlyList<CodeSchemeDto>>.Failure(PlaceQueryErrors.TypeInvalid);
        }

        var all = await store.ListCodeSchemesAsync(cancellationToken).ConfigureAwait(false);
        return Result<IReadOnlyList<CodeSchemeDto>>.Success([.. all.Where(s =>
            (request.IncludeInactive || s.IsActive)
            && (request.CountryCode is null || s.CountryCode is null || s.CountryCode == request.CountryCode)
            && (request.AppliesTo is null || s.AppliesTo.Contains(request.AppliesTo)))]);
    }
}

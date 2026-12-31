namespace Mdm.Application.Parties.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Kernel;

/// <summary>P-32: la empresa del tenant de la petición.</summary>
public sealed record GetTenantCompanyQuery : IQuery<TenantCompanyDto>;

internal sealed class GetTenantCompanyQueryHandler(ITenantCompanyReadStore store, TimeProvider clock) : IQueryHandler<GetTenantCompanyQuery, TenantCompanyDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<TenantCompanyDto>> Handle(GetTenantCompanyQuery request, CancellationToken cancellationToken) =>
        Result<TenantCompanyDto>.Success(await store.GetAsync(BusinessClock.Today(clock), cancellationToken).ConfigureAwait(false));
}

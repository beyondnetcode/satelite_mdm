namespace Mdm.Application.Organization.Tenants.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Domain.Kernel;

internal sealed class SuspendTenantCommandHandler : ICommandHandler<SuspendTenantCommand, long>
{
    private readonly TenantMutationExecutor _executor;

    public SuspendTenantCommandHandler(TenantMutationExecutor executor)
    {
        _executor = executor;
    }

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<long>> Handle(SuspendTenantCommand request, CancellationToken cancellationToken) =>
        _executor.ExecuteAsync(
            new TenantMutation(request.TenantId, request.ExpectedVersion, AuditActions.TenantSuspended, request.Reason),
            (tenant, actor) => tenant.Suspend(actor),
            cancellationToken);
}

namespace Mdm.Application.Organization.Branches.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

internal sealed class CloseBranchCommandHandler : ICommandHandler<CloseBranchCommand, long>
{
    private readonly TenantMutationExecutor _executor;

    public CloseBranchCommandHandler(TenantMutationExecutor executor)
    {
        _executor = executor;
    }

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<long>> Handle(CloseBranchCommand request, CancellationToken cancellationToken) =>
        _executor.ExecuteAsync(
            new TenantMutation(request.TenantId, request.ExpectedVersion, AuditActions.BranchClosed, request.Reason, request.BranchId),
            (tenant, actor) => tenant.CloseBranch(BranchId.Load(request.BranchId), actor, request.Reason),
            cancellationToken);
}

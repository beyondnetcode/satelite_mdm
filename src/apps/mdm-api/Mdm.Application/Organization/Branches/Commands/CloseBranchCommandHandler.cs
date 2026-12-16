namespace Mdm.Application.Organization.Branches.Commands;

using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

internal sealed class CloseBranchCommandHandler : ICommandHandler<CloseBranchCommand, long>
{
    private readonly TenantMutationExecutor _executor;

    public CloseBranchCommandHandler(TenantMutationExecutor executor)
    {
        _executor = executor;
    }

    public Task<Result<long>> Handle(CloseBranchCommand request, CancellationToken cancellationToken) =>
        _executor.ExecuteAsync(
            new TenantMutation(request.TenantId, request.ExpectedVersion, AuditActions.BranchClosed, request.Reason, request.BranchId),
            (tenant, actor) => tenant.CloseBranch(BranchId.Load(request.BranchId), actor, request.Reason),
            cancellationToken);
}

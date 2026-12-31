namespace Mdm.Application.Organization.Branches.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

internal sealed class UpdateBranchCommandHandler : ICommandHandler<UpdateBranchCommand, long>
{
    private readonly TenantMutationExecutor _executor;

    public UpdateBranchCommandHandler(TenantMutationExecutor executor)
    {
        _executor = executor;
    }

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<long>> Handle(UpdateBranchCommand request, CancellationToken cancellationToken) =>
        _executor.ExecuteAsync(
            new TenantMutation(request.TenantId, request.ExpectedVersion, AuditActions.BranchUpdated, null, request.BranchId),
            (tenant, actor) => tenant.UpdateBranch(BranchId.Load(request.BranchId), Name.Create(request.Name), actor),
            cancellationToken);
}

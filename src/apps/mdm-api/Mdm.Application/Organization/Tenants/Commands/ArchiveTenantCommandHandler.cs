namespace Mdm.Application.Organization.Tenants.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Domain.Kernel;

internal sealed class ArchiveTenantCommandHandler : ICommandHandler<ArchiveTenantCommand, long>
{
    private readonly TenantMutationExecutor _executor;

    public ArchiveTenantCommandHandler(TenantMutationExecutor executor)
    {
        _executor = executor;
    }

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<long>> Handle(ArchiveTenantCommand request, CancellationToken cancellationToken) =>
        _executor.ExecuteAsync(
            new TenantMutation(request.TenantId, request.ExpectedVersion, AuditActions.TenantArchived, request.Reason),
            (tenant, actor) => tenant.Archive(actor),
            cancellationToken);
}

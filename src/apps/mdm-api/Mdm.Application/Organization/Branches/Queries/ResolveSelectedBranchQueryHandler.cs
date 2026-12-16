namespace Mdm.Application.Organization.Branches.Queries;

using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Organization.Abstractions;
using Mdm.Domain.Kernel;

internal sealed class ResolveSelectedBranchQueryHandler : IQueryHandler<ResolveSelectedBranchQuery, Guid?>
{
    private readonly IBranchContext _branchContext;
    private readonly ITenantReadStore _store;

    public ResolveSelectedBranchQueryHandler(IBranchContext branchContext, ITenantReadStore store)
    {
        _branchContext = branchContext;
        _store = store;
    }

    public async Task<Result<Guid?>> Handle(ResolveSelectedBranchQuery request, CancellationToken cancellationToken)
    {
        if (_branchContext.SelectedBranchId is not { } branchId)
        {
            return Result<Guid?>.Success(null);
        }

        // La consulta corre con el filtro de tenant activo: una sede de otro tenant no existe aquí, y la
        // respuesta es la misma que para un identificador que no existe en ninguna parte.
        return await _store.BranchExistsAsync(branchId, cancellationToken).ConfigureAwait(false)
            ? Result<Guid?>.Success(branchId)
            : Result<Guid?>.Failure(ApplicationErrors.BranchForbidden);
    }
}

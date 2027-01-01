using Microsoft.AspNetCore.Authorization;
using Mdm.Application.Services.Abstractions;

namespace Mdm.Presentation.Security;

/// <summary><see cref="IServiceApprovalAccess"/> con la misma política que protege las rutas de aprobar: el permiso se decide en un solo sitio.</summary>
internal sealed class HttpContextServiceApprovalAccess(IHttpContextAccessor accessor, IAuthorizationService authorization) : IServiceApprovalAccess
{
    public async Task<bool> CanApproveAsync() =>
        accessor.HttpContext?.User is { } user
        && (await authorization.AuthorizeAsync(user, null, MdmPolicies.ServicesApprove).ConfigureAwait(false)).Succeeded;
}

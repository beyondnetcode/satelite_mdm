using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;

namespace Mdm.Presentation.Security;

/// <summary>Requisito: el portador trae un tenant válido y, si la política lo pide, un scope de la operación.</summary>
public sealed class TenantScopeRequirement(string policy) : IAuthorizationRequirement
{
    public string Policy { get; } = policy;
}

/// <summary>
/// Evalúa <see cref="TenantScopeRequirement"/> contra los claims firmados por UMS. Deniega por defecto:
/// sin <c>tenant_id</c>, con un tenant ambiguo o sin el scope, no concede (403).
/// </summary>
internal sealed class TenantScopeAuthorizationHandler(IOptions<AuthorizationScopeSettings> settings, ApprovalScopeWatch watch)
    : AuthorizationHandler<TenantScopeRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, TenantScopeRequirement requirement)
    {
        if (CurrentUserClaims.TenantOf(context.User) is null)
        {
            return Task.CompletedTask;
        }

        watch.Check(context.User);
        var scopes = settings.Value.ScopesFor(requirement.Policy);
        if (scopes.Count == 0 || scopes.Any(CurrentUserClaims.ScopesOf(context.User).Contains))
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}

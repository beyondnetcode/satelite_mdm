using Doukast.Tenancy.Projection;
using Microsoft.AspNetCore.Authorization;

namespace Mdm.Presentation.Security;

/// <summary>
/// Requisito: el portador es del tenant interno de la suite. Lo pide todo cambio de un dato de la plataforma, porque lo ven
/// todos los tenants (D-069; la misma regla que los menús de la plataforma en <c>ssm-api</c>).
/// </summary>
public sealed class InternalTenantRequirement : IAuthorizationRequirement;

/// <summary>
/// Comprueba el tipo del tenant del portador en la proyección de SSM. Cerrado por defecto: sin tenant, sin fila o con otro
/// tipo no concede (403). Es de ámbito de petición porque lee la base.
/// </summary>
internal sealed class InternalTenantAuthorizationHandler(ITenantDirectory tenants) : AuthorizationHandler<InternalTenantRequirement>
{
    /// <summary>Valor de <c>type</c> en <c>ssm.tenant.state</c> para el tenant que opera la suite.</summary>
    internal const string InternalType = "INTERNAL";

    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, InternalTenantRequirement requirement)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (CurrentUserClaims.TenantOf(context.User) is not { } tenantId)
        {
            return;
        }

        var tenant = await tenants.FindAsync(tenantId).ConfigureAwait(false);
        if (tenant is not null && string.Equals(tenant.Type, InternalType, StringComparison.Ordinal))
        {
            context.Succeed(requirement);
        }
    }
}

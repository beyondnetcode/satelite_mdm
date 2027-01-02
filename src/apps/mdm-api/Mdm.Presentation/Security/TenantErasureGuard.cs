using System.Globalization;
using Mdm.Application.Common;
using Mdm.Application.TenantErasures;
using Mdm.Presentation.Http;

namespace Mdm.Presentation.Security;

/// <summary>
/// Corta toda petición de un tenant mientras se borran sus datos (D-127): a medias, ni leer ni escribir tiene sentido. Va detrás del guardia de la
/// proyección, así que un tenant eliminado recibe su <c>403</c>. Sin tenant deja pasar: esa petición la rechaza la autorización. Las sondas quedan fuera.
/// </summary>
internal sealed class TenantErasureGuard(RequestDelegate next)
{
    private const int RetryAfterSeconds = 30;

    public async Task InvokeAsync(HttpContext context, ITenantErasures erasures)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(erasures);
        if (!context.Request.Path.StartsWithSegments("/health", StringComparison.Ordinal)
            && CurrentUserClaims.TenantOf(context.User) is { } tenant
            && await erasures.IsPendingAsync(tenant, context.RequestAborted).ConfigureAwait(false))
        {
            context.Response.Headers.RetryAfter = RetryAfterSeconds.ToString(CultureInfo.InvariantCulture);
            await Problems.FromError(context, ApplicationErrors.Tenants.DataErasureInProgress).ExecuteAsync(context).ConfigureAwait(false);
            return;
        }

        await next(context).ConfigureAwait(false);
    }
}

using System.Globalization;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Microsoft.AspNetCore.Diagnostics;

namespace Mdm.Presentation.Http;

/// <summary>
/// Una escritura que no obtuvo su turno a tiempo (<see cref="TurnTimeoutException"/>) no es un fallo: no guardó nada y puede repetirse. Responde
/// <c>503</c> con <c>Retry-After</c> en vez de un <c>500</c> genérico (D-130).
/// </summary>
internal sealed class TurnTimeoutExceptionHandler : IExceptionHandler
{
    private const int RetryAfterSeconds = 5;

    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(httpContext);
        if (exception is not TurnTimeoutException)
        {
            return false;
        }

        httpContext.Response.Headers.RetryAfter = RetryAfterSeconds.ToString(CultureInfo.InvariantCulture);
        await Problems.FromError(httpContext, ApplicationErrors.Server.Busy).ExecuteAsync(httpContext).ConfigureAwait(false);
        return true;
    }
}

namespace Mdm.Application.Common.Behaviors;

using MediatR;

/// <summary>
/// Pone en hora el <see cref="BusinessClock"/> de la petición con la zona del tenant. Va antes que la validación, que ya compara fechas
/// con el día de hoy.
/// </summary>
public sealed class TenantDayBehavior<TRequest, TResponse>(BusinessClock clock, ITenantTimeZoneReader zones) : IPipelineBehavior<TRequest, TResponse>
    where TRequest : notnull
{
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(next);
        if (!clock.IsSet)
        {
            clock.UseZone(await zones.GetAsync(cancellationToken).ConfigureAwait(false));
        }

        return await next().ConfigureAwait(false);
    }
}

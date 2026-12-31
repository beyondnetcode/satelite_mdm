namespace Mdm.Application.Common;

/// <summary>
/// Reloj de la petición: el instante y el día civil de las vigencias (G-575), que es el del tenant en la zona horaria que eligió en
/// la suite (G-731). La fija <see cref="Behaviors.TenantDayBehavior{TRequest, TResponse}"/>; sin ella, el día es el de la plataforma.
/// </summary>
public sealed class BusinessClock(TimeProvider clock)
{
    /// <summary>Lima, sin horario de verano: la del tenant que aún no eligió y la de los trabajos que no son de ningún tenant.</summary>
    private static readonly TimeZoneInfo Platform = TimeZoneInfo.CreateCustomTimeZone("America/Lima", TimeSpan.FromHours(-5), "America/Lima", "America/Lima");

    private TimeZoneInfo? _tenantZone;

    public DateTimeOffset UtcNow => clock.GetUtcNow();

    public DateOnly Today => DayIn(clock, _tenantZone ?? Platform);

    /// <summary>¿Ya se buscó la zona del tenant en este alcance? Una petición puede enviar varios mensajes.</summary>
    internal bool IsSet { get; private set; }

    /// <summary>Zona IANA. Una que el servidor no conoce no impide trabajar: queda la de la plataforma.</summary>
    public void UseZone(string? zone)
    {
        IsSet = true;
        _tenantZone = zone is not null && TimeZoneInfo.TryFindSystemTimeZoneById(zone, out var found) ? found : null;
    }

    /// <summary>El día de lo que no es de ningún tenant: importaciones y sucesiones de Geografía.</summary>
    public static DateOnly PlatformToday(TimeProvider clock)
    {
        ArgumentNullException.ThrowIfNull(clock);
        return DayIn(clock, Platform);
    }

    private static DateOnly DayIn(TimeProvider clock, TimeZoneInfo zone) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), zone).DateTime);
}

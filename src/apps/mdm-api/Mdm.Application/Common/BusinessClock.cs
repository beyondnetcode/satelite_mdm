namespace Mdm.Application.Common;

/// <summary>Día civil de las vigencias: el de Lima, sin horario de verano (supuesto G-575 del contrato).</summary>
public static class BusinessClock
{
    private static readonly TimeSpan Lima = TimeSpan.FromHours(-5);

    public static DateOnly Today(TimeProvider clock) => DateOnly.FromDateTime(clock.GetUtcNow().ToOffset(Lima).DateTime);
}

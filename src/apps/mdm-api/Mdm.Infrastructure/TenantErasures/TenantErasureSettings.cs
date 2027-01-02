using Microsoft.Extensions.Options;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>Sección <c>TenantErasures</c>.</summary>
public sealed class TenantErasureOptions
{
    public const string Section = "TenantErasures";

    /// <summary>¿Borra esta réplica los datos de los tenants que SSM pide? Sin ninguna que lo haga, esos tenants siguen cerrados.</summary>
    public bool WorkerEnabled { get; set; } = true;

    /// <summary>Cuántos socios, ubicaciones o servicios salen en cada transacción.</summary>
    public int BatchSize { get; set; } = 500;
}

/// <summary>Con qué tamaño y con qué reloj se borra.</summary>
public sealed class TenantErasureSettings(IOptions<TenantErasureOptions> options, TimeProvider clock)
{
    /// <summary>SQL Server no admite más de 2100 parámetros, y cada identificador del lote es uno.</summary>
    public int BatchSize { get; } = Math.Clamp(options.Value.BatchSize, 1, 2000);

    public TimeProvider Clock { get; } = clock;

    /// <summary>
    /// Cuánto se espera para dar por borrado a un tenant eliminado: una petición que entró antes de cerrarlo puede escribir todavía.
    /// </summary>
    public TimeSpan QuietPeriod { get; } = TimeSpan.FromMinutes(2);
}

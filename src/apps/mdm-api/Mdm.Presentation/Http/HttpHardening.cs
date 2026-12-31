using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Extensions.Options;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Http;

/// <summary>
/// Límites de la API (sección <c>HttpHardening</c>). Los valores siguen la línea base de ADR-0119 (cuerpo de
/// 1 MB); el cupo por minuto es provisional mientras falte el ADR de limitación de peticiones (G-388).
/// </summary>
public sealed class HttpHardeningSettings
{
    public const string SectionName = "HttpHardening";

    /// <summary>Peticiones por minuto de un mismo sujeto y tenant (o de una IP anónima) en toda la API.</summary>
    public int PermitsPerMinute { get; set; } = 300;

    /// <summary>Altas de socios y ubicaciones por minuto de un mismo sujeto y tenant (enumeración por 409, MDM-SEC-09).</summary>
    public int CreatePermitsPerMinute { get; set; } = 20;

    /// <summary>Consultas al geocodificador por minuto de un mismo sujeto y tenant: cada una se paga (ADR-MDM-004).</summary>
    public int GeocodePermitsPerMinute { get; set; } = 20;

    /// <summary>Tamaño máximo del cuerpo de una petición, en bytes (ADR-0119 §2: 1 MB).</summary>
    public long MaxRequestBodyBytes { get; set; } = 1024 * 1024;
}

/// <summary>
/// Endurecimiento HTTP de <c>mdm-api</c> (MDM-SEC-07): limitación de peticiones con 429 y <c>Retry-After</c>,
/// límite de cuerpo, cabeceras de seguridad, HSTS y redirección HTTPS fuera de Development, sin cabecera
/// <c>Server</c>, y una guarda que impide arrancar fuera de Development con configuración de desarrollo.
/// </summary>
public static class HttpHardening
{
    /// <summary>Política de limitación del alta de socios y ubicaciones.</summary>
    public const string CreatePolicy = "mdm.alta";

    /// <summary>Política de limitación de la geocodificación.</summary>
    public const string GeocodePolicy = "mdm.geocodificacion";

    public static WebApplicationBuilder AddMdmHttpHardening(this WebApplicationBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);
        ProductionConfigurationGuard.Enforce(builder.Configuration, builder.Environment);

        // Se leen como opciones, no al registrar: así la configuración de cada entorno (y de las pruebas) llega entera.
        builder.Services.AddOptions<HttpHardeningSettings>().BindConfiguration(HttpHardeningSettings.SectionName);
        builder.Services.AddOptions<KestrelServerOptions>()
            .Configure<IOptions<HttpHardeningSettings>>((kestrel, settings) =>
            {
                kestrel.AddServerHeader = false;
                kestrel.Limits.MaxRequestBodySize = settings.Value.MaxRequestBodyBytes;
            });

        builder.Services.AddHsts(options =>
        {
            options.MaxAge = TimeSpan.FromDays(365);
            options.IncludeSubDomains = true;
        });

        builder.Services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http =>
                PerMinute(PartitionOf(http), SettingsOf(http).PermitsPerMinute));
            options.AddPolicy(CreatePolicy, http => PerMinute(PartitionOf(http), SettingsOf(http).CreatePermitsPerMinute));
            options.AddPolicy(GeocodePolicy, http => PerMinute(PartitionOf(http), SettingsOf(http).GeocodePermitsPerMinute));
            options.OnRejected = (context, _) =>
            {
                var retryAfter = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var wait) ? wait : TimeSpan.FromMinutes(1);
                context.HttpContext.Response.Headers.RetryAfter =
                    ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
                return ValueTask.CompletedTask;
            };
        });

        return builder;
    }

    /// <summary>Cabeceras, HSTS, HTTPS y límite de cuerpo: antes de la autenticación.</summary>
    public static WebApplication UseMdmTransportHardening(this WebApplication app)
    {
        ArgumentNullException.ThrowIfNull(app);
        if (!app.Environment.IsDevelopment())
        {
            app.UseHsts();
            app.UseHttpsRedirection();
        }

        app.Use(async (http, next) =>
        {
            var headers = http.Response.Headers;
            headers.XContentTypeOptions = "nosniff";
            headers.XFrameOptions = "DENY";
            headers["Referrer-Policy"] = "no-referrer";
            headers.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";
            headers.CacheControl = "no-store";

            // Kestrel corta el cuerpo por encima del límite; esto responde antes, también en hospedajes sin Kestrel.
            // Un endpoint puede declarar el suyo (IRequestSizeLimitMetadata), que Kestrel aplica también al cuerpo sin Content-Length.
            var own = http.GetEndpoint()?.Metadata.GetMetadata<IRequestSizeLimitMetadata>()?.MaxRequestBodySize;
            if (http.Request.ContentLength > (own ?? SettingsOf(http).MaxRequestBodyBytes))
            {
                http.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
                return;
            }

            await next(http).ConfigureAwait(false);
        });
        return app;
    }

    private static HttpHardeningSettings SettingsOf(HttpContext http) =>
        http.RequestServices.GetRequiredService<IOptions<HttpHardeningSettings>>().Value;

    /// <summary>
    /// Sujeto y tenant del portador ya autenticado; sin portador, la IP. Por eso el limitador va después de
    /// <c>UseAuthentication</c>.
    /// </summary>
    private static string PartitionOf(HttpContext http)
    {
        var subject = http.User.FindFirst(CurrentUserClaims.Subject)?.Value;
        var tenant = CurrentUserClaims.TenantOf(http.User);
        return subject is not null && tenant is not null
            ? $"u:{tenant}:{subject}"
            : $"ip:{http.Connection.RemoteIpAddress}";
    }

    private static RateLimitPartition<string> PerMinute(string key, int permits) =>
        RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = Math.Max(1, permits),
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        });
}

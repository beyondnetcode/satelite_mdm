using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;

namespace Mdm.Presentation.Security;

/// <summary>
/// Eventos de seguridad estructurados de <c>mdm-api</c> (MDM-SEC-06): fallo de autenticación, petición sin
/// credencial, denegación, sede seleccionada ajena al tenant y conflicto de unicidad. Nunca llevan el token ni el cuerpo; solo el tipo de fallo,
/// el sujeto, el tenant, el método y la ruta. El destino gobernado y el enmascarado de PII siguen en G-004.
/// </summary>
internal static partial class SecurityEvents
{
    private const string Category = "Mdm.Security";

    public static void AuthenticationFailed(HttpContext http, Exception failure) =>
        LogAuthenticationFailed(LoggerOf(http), failure.GetType().Name, http.Request.Method, http.Request.Path);

    public static void Challenged(HttpContext http) =>
        LogChallenged(LoggerOf(http), http.Request.Method, http.Request.Path);

    public static void Denied(HttpContext http) =>
        LogDenied(
            LoggerOf(http),
            http.User.FindFirst(CurrentUserClaims.Subject)?.Value,
            CurrentUserClaims.TenantOf(http.User),
            http.Request.Method,
            http.Request.Path);

    /// <summary>La sede de <c>X-Branch-Id</c> no pertenece al tenant del portador (403). Lleva la sede pedida.</summary>
    public static void BranchDenied(HttpContext http) =>
        LogBranchDenied(
            LoggerOf(http),
            BranchHeader.Read(http.Request).BranchId,
            http.User.FindFirst(CurrentUserClaims.Subject)?.Value,
            CurrentUserClaims.TenantOf(http.User),
            http.Request.Method,
            http.Request.Path);

    public static void UniquenessConflict(HttpContext http, string code) =>
        LogUniquenessConflict(
            LoggerOf(http),
            code,
            http.User.FindFirst(CurrentUserClaims.Subject)?.Value,
            CurrentUserClaims.TenantOf(http.User),
            http.Request.Method,
            http.Request.Path);

    private static ILogger LoggerOf(HttpContext http) =>
        http.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger(Category);

    // Los generadores de LoggerMessage toman un parámetro por campo estructurado del evento.
#pragma warning disable S107
    [LoggerMessage(EventId = 4010, EventName = "auth.failed", Level = LogLevel.Warning,
        Message = "Portador rechazado ({Failure}) en {Method} {Path}")]
    private static partial void LogAuthenticationFailed(ILogger logger, string failure, string method, string path);

    [LoggerMessage(EventId = 4011, EventName = "auth.challenge", Level = LogLevel.Information,
        Message = "Petición sin credencial válida en {Method} {Path}")]
    private static partial void LogChallenged(ILogger logger, string method, string path);

    [LoggerMessage(EventId = 4030, EventName = "authz.denied", Level = LogLevel.Warning,
        Message = "Acceso denegado a {Subject} del tenant {TenantId} en {Method} {Path}")]
    private static partial void LogDenied(ILogger logger, string? subject, Guid? tenantId, string method, string path);

    [LoggerMessage(EventId = 4031, EventName = "authz.branch_denied", Level = LogLevel.Warning,
        Message = "Sede {BranchId} ajena al tenant {TenantId} pedida por {Subject} en {Method} {Path}")]
    private static partial void LogBranchDenied(ILogger logger, Guid? branchId, string? subject, Guid? tenantId, string method, string path);

    [LoggerMessage(EventId = 4090, EventName = "conflict.uniqueness", Level = LogLevel.Warning,
        Message = "Conflicto de unicidad {Code} de {Subject} del tenant {TenantId} en {Method} {Path}")]
    private static partial void LogUniquenessConflict(ILogger logger, string code, string? subject, Guid? tenantId, string method, string path);
#pragma warning restore S107
}

/// <summary>
/// Envuelve el manejador de resultados de autorización por defecto para registrar cada 401 y 403 como evento
/// de seguridad. La respuesta no cambia.
/// </summary>
internal sealed class SecurityEventsAuthorizationResultHandler : IAuthorizationMiddlewareResultHandler
{
    private readonly AuthorizationMiddlewareResultHandler _default = new();

    public Task HandleAsync(RequestDelegate next, HttpContext context, AuthorizationPolicy policy, PolicyAuthorizationResult authorizeResult)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(authorizeResult);
        if (authorizeResult.Challenged)
        {
            SecurityEvents.Challenged(context);
        }
        else if (authorizeResult.Forbidden)
        {
            SecurityEvents.Denied(context);
        }

        return _default.HandleAsync(next, context, policy, authorizeResult);
    }
}

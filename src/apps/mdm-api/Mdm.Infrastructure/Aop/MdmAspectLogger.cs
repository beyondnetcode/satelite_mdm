using System.Diagnostics;
using System.Reflection;
using BeyondNetCode.Shell.Aop;
using BeyondNetCode.Shell.Aop.Aspects;
using Microsoft.Extensions.Logging;
using Mdm.Application.Common.Aop;
using MelLogger = Microsoft.Extensions.Logging.ILogger;

namespace Mdm.Infrastructure.Aop;

/// <summary>
/// Las trazas de los manejadores sobre el registro de la API: qué manejador, cuánto tardó y si falló. De los argumentos solo
/// salen el nombre y el tipo, nunca el valor: llevan identificadores fiscales, direcciones y contactos.
/// </summary>
internal sealed partial class MdmAspectLogger(ILoggerFactory loggerFactory) : IMdmLogger
{
    public void OnEntry(IJoinPoint joinPoint, Argument[] arguments, string requestId)
    {
        var log = Logger(joinPoint);
        if (log.IsEnabled(LogLevel.Debug))
        {
            var parameters = string.Join(", ", (arguments ?? []).Select(a => $"{a.Name}:{a.Type}"));
            Entered(log, StageOf(joinPoint), parameters);
        }
    }

    public void OnExit(IJoinPoint joinPoint, Return @return, string requestId, long duration) => Exit(joinPoint, duration);

    public void OnExit(IJoinPoint joinPoint, string requestId, long duration) => Exit(joinPoint, duration);

    public void OnExit(IJoinPoint joinPoint, Return @return, string requestId) => Exit(joinPoint, null);

    public void OnExit(IJoinPoint joinPoint, string requestId) => Exit(joinPoint, null);

    /// <summary>
    /// Deja en la traza qué paso falló. No escribe un error: la excepción se relanza y la registra quien la maneja, una sola vez.
    /// </summary>
    public void OnException(IJoinPoint joinPoint, string requestId, Exception ex)
    {
        ArgumentNullException.ThrowIfNull(joinPoint);
        var real = ex;
        while (real is TargetInvocationException { InnerException: { } inner })
        {
            real = inner;
        }

        var stage = StageOf(joinPoint);
        Activity.Current?.SetTag("mdm.failed_stage", stage);
        Activity.Current?.SetTag("exception.type", real.GetType().FullName);
        Failed(Logger(joinPoint), stage, real.GetType().Name);
    }

    private MelLogger Logger(IJoinPoint joinPoint) => loggerFactory.CreateLogger(joinPoint.TargetType);

    private static string StageOf(IJoinPoint joinPoint) => $"{joinPoint.TargetType.Name}.{joinPoint.MethodInfo.Name}";

    private void Exit(IJoinPoint joinPoint, long? duration) => Exited(Logger(joinPoint), StageOf(joinPoint), duration);

    [LoggerMessage(Level = LogLevel.Debug, Message = "→ {Stage} params=[{Parameters}]")]
    private static partial void Entered(MelLogger logger, string stage, string parameters);

    [LoggerMessage(Level = LogLevel.Information, Message = "← {Stage} en {Duration} ms")]
    private static partial void Exited(MelLogger logger, string stage, long? duration);

    [LoggerMessage(Level = LogLevel.Debug, Message = "✗ {Stage} falló con {ExceptionType}")]
    private static partial void Failed(MelLogger logger, string stage, string exceptionType);
}

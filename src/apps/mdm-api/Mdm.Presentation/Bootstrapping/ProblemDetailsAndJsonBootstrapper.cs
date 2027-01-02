using BeyondNetCode.Shell.Bootstrapper.Interface;
using Mdm.Presentation.Http;

namespace Mdm.Presentation.Bootstrapping;

/// <summary>
/// Errores como <c>application/problem+json</c> (RFC 9457) en toda la API, incluidas las excepciones no controladas y los
/// 401, 403 y 404 que genera el framework: todos llevan <c>type</c> y <c>code</c>. Fija además el formato de los instantes.
/// </summary>
public sealed class ProblemDetailsAndJsonBootstrapper(WebApplicationBuilder builder) : IBootstrapper<WebApplicationBuilder>
{
    public WebApplicationBuilder? Result { get; } = builder;

    public void Run()
    {
        ArgumentNullException.ThrowIfNull(Result);
        Result.Services.AddProblemDetails(options =>
            options.CustomizeProblemDetails = context => ProblemDetailsDefaults.Apply(context.HttpContext, context.ProblemDetails));
        Result.Services.AddExceptionHandler<BadRequestExceptionHandler>();
        Result.Services.AddExceptionHandler<TurnTimeoutExceptionHandler>();
        Result.Services.ConfigureHttpJsonOptions(options =>
            options.SerializerOptions.Converters.Add(new Iso8601MillisecondsConverter()));
    }
}

using Microsoft.AspNetCore.Mvc;

namespace Mdm.Presentation.Http;

/// <summary>
/// Completa los Problem Details que genera el propio framework (401, 403, 404 de ruta, excepciones) con
/// <c>type</c>, <c>instance</c>, el <c>code</c> del contrato y los textos en el idioma pedido, para que toda respuesta de error los lleve.
/// </summary>
public static class ProblemDetailsDefaults
{
    /// <summary>Enlace estable al significado del estado en RFC 9110.</summary>
    public static string TypeFor(int status) =>
        $"https://httpwg.org/specs/rfc9110.html#status.{status}";

    public static void Apply(HttpContext http, ProblemDetails problem)
    {
        ArgumentNullException.ThrowIfNull(http);
        ArgumentNullException.ThrowIfNull(problem);

        var status = problem.Status ?? http.Response.StatusCode;
        problem.Type = TypeFor(status);
        problem.Instance ??= http.Request.Path;
        if (problem.Extensions.ContainsKey("code") || FrameworkProblems.Of(status) is not { } own)
        {
            return;
        }

        var language = ProblemLanguage.Of(http.Request);
        (problem.Title, problem.Detail) = own.In(language);
        ProblemLanguage.Announce(http.Response, language);
        if (own.Code is not null)
        {
            problem.Extensions["code"] = own.Code;
        }
    }
}

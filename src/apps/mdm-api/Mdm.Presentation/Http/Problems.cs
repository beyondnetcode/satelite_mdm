using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Common;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Http;

/// <summary>Construcción de Problem Details (RFC 9457) con la extensión <c>code</c> del contrato y los textos en el idioma pedido.</summary>
public static class Problems
{
    /// <summary>
    /// Problem Details de un código de error. Un código desconocido es un defecto nuestro, no del
    /// cliente: se registra y responde 500 en vez de disfrazarlo de 400.
    /// </summary>
    /// <param name="http">Petición.</param>
    /// <param name="error">Código de error del resultado.</param>
    /// <param name="limits">Extensiones propias del fallo o del endpoint; si faltan, las del listado de Party.</param>
    public static IResult FromError(HttpContext http, string error, IReadOnlyList<KeyValuePair<string, object>>? limits = null)
    {
        ArgumentNullException.ThrowIfNull(http);
        ArgumentNullException.ThrowIfNull(error);

        if (!DomainErrorStatusMapper.TryMap(error, out var spec))
        {
            http.RequestServices.GetService<ILoggerFactory>()?
                .CreateLogger("Mdm.Presentation.Problems")
                .LogError("Código de error sin correspondencia HTTP: {ErrorCode} en {Method} {Path}", error, http.Request.Method, http.Request.Path);
            return TypedResults.Problem(Unexpected(http));
        }

        if (error is PartyErrors.CodeNotUnique or PartyErrors.IdentifierDuplicate or ServiceErrors.CodeNotUnique)
        {
            // Un 409 de unicidad revela que el código o el identificador ya existen: se registra (MDM-SEC-09).
            SecurityEvents.UniquenessConflict(http, error);
        }

        // De qué campo es un 400 lo dice el propio fallo si dos campos comparten regla; si no, la tabla.
        var details = limits ?? [.. PartyErrorSpecs.LimitsOf(error)];
        var field = details.FirstOrDefault(d => d.Key == ApplicationErrors.FieldDetail).Value as string;
        var problem = Build(http, error, spec);
        if (spec.Code == DomainErrorStatusMapper.ValidationFailed)
        {
            problem.Extensions["errors"] = new Dictionary<string, string[]>
            {
                [field ?? DomainErrorStatusMapper.FieldOf(error)] = [error],
            };
        }

        foreach (var (name, value) in details.Where(d => d.Key != ApplicationErrors.FieldDetail))
        {
            problem.Extensions[name] = value;
        }

        return TypedResults.Problem(problem);
    }

    /// <summary>500 sin <c>code</c>: se lo pone, con sus textos en el idioma pedido, <see cref="ProblemDetailsDefaults"/>.</summary>
    private static ProblemDetails Unexpected(HttpContext http)
    {
        var problem = new ProblemDetails { Status = StatusCodes.Status500InternalServerError };
        ProblemDetailsDefaults.Apply(http, problem);
        return problem;
    }

    private static ProblemDetails Build(HttpContext http, string error, ProblemSpec spec)
    {
        var language = ProblemLanguage.Of(http.Request);
        var text = EnglishProblemTexts.In(language, error, spec);
        ProblemLanguage.Announce(http.Response, language);
        var problem = new ProblemDetails
        {
            Type = ProblemDetailsDefaults.TypeFor(spec.Status),
            Title = text.Title,
            Status = spec.Status,
            Detail = text.Detail,
            Instance = http.Request.Path,
        };
        problem.Extensions["code"] = spec.Code;
        return problem;
    }
}

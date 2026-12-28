using Microsoft.AspNetCore.Mvc;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Http;

/// <summary>Construcción de Problem Details (RFC 9457) con la extensión <c>code</c> del contrato.</summary>
public static class Problems
{
    private const string UnexpectedCode = "server.unexpected_error";

    /// <summary>
    /// Problem Details de un código de error. Un código desconocido es un defecto nuestro, no del
    /// cliente: se registra y responde 500 en vez de disfrazarlo de 400.
    /// </summary>
    /// <param name="http">Petición.</param>
    /// <param name="error">Código de error del resultado.</param>
    /// <param name="limits">Extensiones propias del endpoint; si faltan, las del listado de Party.</param>
    public static IResult FromError(HttpContext http, string error, IReadOnlyList<KeyValuePair<string, object>>? limits = null)
    {
        ArgumentNullException.ThrowIfNull(http);
        ArgumentNullException.ThrowIfNull(error);

        if (!DomainErrorStatusMapper.TryMap(error, out var spec))
        {
            http.RequestServices.GetService<ILoggerFactory>()?
                .CreateLogger("Mdm.Presentation.Problems")
                .LogError("Código de error sin correspondencia HTTP: {ErrorCode} en {Method} {Path}", error, http.Request.Method, http.Request.Path);
            spec = new ProblemSpec(
                StatusCodes.Status500InternalServerError,
                UnexpectedCode,
                "Error inesperado",
                "El servidor no pudo completar la operación.");
            return Create(http, spec);
        }

        if (error is DomainErrors.Tenant.CodeNotUnique or DomainErrors.Tenant.CompanyReferenceNotUnique
            or PartyErrors.CodeNotUnique or PartyErrors.IdentifierDuplicate)
        {
            // Un 409 de unicidad revela que el código o la referencia ya existen: se registra (MDM-SEC-09).
            SecurityEvents.UniquenessConflict(http, error);
        }

        var problem = Build(http, spec);
        if (spec.Code == DomainErrorStatusMapper.ValidationFailed)
        {
            problem.Extensions["errors"] = new Dictionary<string, string[]>
            {
                [DomainErrorStatusMapper.FieldOf(error)] = [error],
            };
        }

        foreach (var (name, value) in limits ?? PartyErrorSpecs.LimitsOf(error))
        {
            problem.Extensions[name] = value;
        }

        return TypedResults.Problem(problem);
    }

    /// <summary>Problem Details con un especificador ya resuelto (sin campo <c>errors</c>).</summary>
    public static IResult Create(HttpContext http, ProblemSpec spec) => TypedResults.Problem(Build(http, spec));

    private static ProblemDetails Build(HttpContext http, ProblemSpec spec)
    {
        var problem = new ProblemDetails
        {
            Type = ProblemDetailsDefaults.TypeFor(spec.Status),
            Title = spec.Title,
            Status = spec.Status,
            Detail = spec.Detail,
            Instance = http.Request.Path,
        };
        problem.Extensions["code"] = spec.Code;
        return problem;
    }
}

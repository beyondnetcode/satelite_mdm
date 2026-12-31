namespace Mdm.Presentation.Http;

/// <summary>
/// Los errores que no salen de un caso de uso, sino del propio framework (401, 403, 404 de ruta, cuerpo ilegible, excepciones): su
/// <c>code</c>, si el contrato le da uno, y sus textos en español y en inglés.
/// </summary>
internal static class FrameworkProblems
{
    public const string ServerError = "server.unexpected_error";

    private static readonly FrameworkProblem Unexpected = new(
        ServerError,
        new("Error inesperado", "El servidor no pudo completar la operación."),
        new("Unexpected error", "The server could not complete the operation."));

    private static readonly Dictionary<int, FrameworkProblem> ByStatus = new()
    {
        [StatusCodes.Status400BadRequest] = new(
            "request.malformed",
            new("La solicitud no se pudo leer", "El cuerpo o los parámetros de la solicitud no tienen el formato esperado."),
            new("The request could not be read", "The body or the parameters of the request do not have the expected format.")),
        [StatusCodes.Status401Unauthorized] = new(
            "auth.unauthenticated",
            new("No has iniciado sesión", "Falta el portador, venció o no es válido. Vuelve a iniciar sesión."),
            new("You are not signed in", "The bearer token is missing, expired or not valid. Sign in again.")),
        [StatusCodes.Status403Forbidden] = new(
            "auth.forbidden",
            new("No tienes permiso", "Tu acceso no permite esta operación."),
            new("You do not have permission", "Your access does not allow this operation.")),
        [StatusCodes.Status404NotFound] = new(
            "common.not_found",
            new("No encontrado", "No hay nada en esa ruta."),
            new("Not found", "There is nothing at that path.")),
        [StatusCodes.Status405MethodNotAllowed] = new(
            "request.method_not_allowed",
            new("Método no permitido", "La ruta existe, pero no con ese método."),
            new("Method not allowed", "The path exists, but not with that method.")),
        [StatusCodes.Status413PayloadTooLarge] = new(
            "request.payload_too_large",
            new("La solicitud es demasiado grande", "El cuerpo supera el tamaño permitido."),
            new("The request is too large", "The body exceeds the allowed size.")),
        [StatusCodes.Status415UnsupportedMediaType] = new(
            "request.unsupported_media_type",
            new("Formato no admitido", "El tipo de contenido del cuerpo no es el que espera esta operación."),
            new("Unsupported format", "The content type of the body is not the one this operation expects.")),
        [StatusCodes.Status429TooManyRequests] = new(
            "request.too_many_requests",
            new("Demasiadas solicitudes", "Espera lo que indica Retry-After y reintenta."),
            new("Too many requests", "Wait for the time given in Retry-After and try again.")),
    };

    /// <summary>El error de ese estado; <c>null</c> si no tiene uno propio.</summary>
    public static FrameworkProblem? Of(int status) =>
        status >= StatusCodes.Status500InternalServerError ? Unexpected : ByStatus.GetValueOrDefault(status);
}

/// <summary>Un error del framework: su <c>code</c>, que puede faltar, y sus textos.</summary>
internal sealed record FrameworkProblem(string? Code, ProblemText Spanish, ProblemText English)
{
    public ProblemText In(string language) => language == ProblemLanguage.English ? English : Spanish;
}

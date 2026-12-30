using Microsoft.Net.Http.Headers;

namespace Mdm.Presentation.Http;

/// <summary>
/// Idioma de los textos de un error: el que la petición prefiere en <c>Accept-Language</c>, español o inglés. La web manda ahí el que la
/// persona eligió con el botón «Idioma». Sin cabecera, o con otro idioma, español.
/// </summary>
public static class ProblemLanguage
{
    public const string Spanish = "es";
    public const string English = "en";

    public static string Of(HttpRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        return request.GetTypedHeaders().AcceptLanguage
            .Where(language => language.Quality is null or > 0)
            .OrderByDescending(language => language.Quality ?? 1)
            .Select(language => language.Value.ToString().Split('-')[0].ToLowerInvariant())
            .FirstOrDefault(language => language is Spanish or English) ?? Spanish;
    }

    /// <summary>Dice en qué idioma va la respuesta, y que depende de lo que se pidió.</summary>
    public static void Announce(HttpResponse response, string language)
    {
        ArgumentNullException.ThrowIfNull(response);
        response.Headers.ContentLanguage = language;
        response.Headers.AppendCommaSeparatedValues(HeaderNames.Vary, HeaderNames.AcceptLanguage);
    }
}

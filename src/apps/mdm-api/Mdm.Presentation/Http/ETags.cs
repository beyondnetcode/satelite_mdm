using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Net.Http.Headers;

namespace Mdm.Presentation.Http;

/// <summary>Resultado de leer <c>If-Match</c>: la versión esperada o la respuesta de error que corresponde.</summary>
public readonly record struct PreconditionOutcome(long Version, IResult? Failure);

/// <summary>
/// <c>ETag</c> fuerte <c>"&lt;versión&gt;"</c>, <c>If-Match</c> obligatorio en escrituras y
/// <c>If-None-Match</c> en lecturas (contrato §1.1).
/// </summary>
public static partial class ETags
{
    [GeneratedRegex("^\"(?<v>[0-9]{1,18})\"$", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex StrongVersion();

    /// <summary>Valor del <c>ETag</c> de una versión.</summary>
    public static string Format(long version) => $"\"{version.ToString(CultureInfo.InvariantCulture)}\"";

    public static void Set(HttpContext http, long version)
    {
        ArgumentNullException.ThrowIfNull(http);
        http.Response.Headers.ETag = Format(version);
    }

    /// <summary>
    /// Sin cabecera o con <c>*</c>: 428 <c>precondition.required</c>. Con un valor que no es un ETag
    /// fuerte de versión (débil, sin comillas, lista, no numérico): 400 <c>validation.failed</c>.
    /// Una versión 0 llega al caso de uso, que la rechaza como <c>validation.expected_version_invalid</c>.
    /// </summary>
    public static PreconditionOutcome ReadIfMatch(HttpContext http)
    {
        ArgumentNullException.ThrowIfNull(http);
        var values = http.Request.Headers.IfMatch;
        if (values.Count == 0 || string.IsNullOrWhiteSpace(values[0]) || values[0] == "*")
        {
            return new PreconditionOutcome(0, Problems.FromError(http, DomainErrorStatusMapper.PreconditionRequired));
        }

        var match = values.Count == 1 ? StrongVersion().Match(values[0]!.Trim()) : null;
        if (match is { Success: true } && long.TryParse(match.Groups["v"].Value, CultureInfo.InvariantCulture, out var version))
        {
            return new PreconditionOutcome(version, null);
        }

        return new PreconditionOutcome(
            0,
            Problems.FromError(http, Mdm.Application.Common.ApplicationErrors.Validation.ExpectedVersionInvalid));
    }

    /// <summary>
    /// 200 con <c>ETag</c>, o 304 sin cuerpo si <c>If-None-Match</c> contiene el ETag vigente (o <c>*</c>).
    /// </summary>
    public static IResult OkOrNotModified<T>(HttpContext http, long version, T body)
    {
        ArgumentNullException.ThrowIfNull(http);
        Set(http, version);
        return MatchesIfNoneMatch(http, new EntityTagHeaderValue(Format(version)))
            ? TypedResults.StatusCode(StatusCodes.Status304NotModified)
            : TypedResults.Ok(body);
    }

    /// <summary>200 siempre: el <c>ETag</c> sirve para <c>If-Match</c>, pero el cuerpo lleva datos de otros que cambian sin él.</summary>
    public static IResult OkWithVersion<T>(HttpContext http, long version, T body)
    {
        Set(http, version);
        return TypedResults.Ok(body);
    }

    /// <summary>
    /// 200 o 304 con un <c>ETag</c> débil, de un cuerpo que sale de varias fuentes: solo sirve para <c>If-None-Match</c>, no para escribir.
    /// </summary>
    public static IResult OkOrNotModifiedWeak<T>(HttpContext http, string tag, T body)
    {
        ArgumentNullException.ThrowIfNull(http);
        var current = new EntityTagHeaderValue($"\"{tag}\"", isWeak: true);
        http.Response.Headers.ETag = current.ToString();
        return MatchesIfNoneMatch(http, current) ? TypedResults.StatusCode(StatusCodes.Status304NotModified) : TypedResults.Ok(body);
    }

    /// <summary>
    /// 200 o 304 de una lista, que no tiene un agregado dueño: su <c>ETag</c> es un entero derivado del contenido, con la
    /// misma forma que una versión. Cambia si cambia cualquier fila o el filtro.
    /// </summary>
    public static IResult OkOrNotModifiedByContent<T>(HttpContext http, T body)
    {
        var hash = SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(body));
        const ulong EighteenDigits = 999_999_999_999_999_999;
        return OkOrNotModified(http, (long)(BinaryPrimitives.ReadUInt64BigEndian(hash) % EighteenDigits) + 1, body);
    }

    /// <summary>
    /// Precondición de un recurso que se declara o se cambia con el mismo <c>PUT</c> (RS-03): <c>If-None-Match: *</c> lo
    /// declara (versión nula) e <c>If-Match</c> lo cambia. Las dos a la vez, o un <c>If-None-Match</c> que no es <c>*</c>,
    /// son 400; ninguna, 428.
    /// </summary>
    public static PreconditionOutcome? ReadDeclareOrMatch(HttpContext http)
    {
        ArgumentNullException.ThrowIfNull(http);
        var declare = http.Request.Headers.IfNoneMatch;
        if (declare.Count == 0)
        {
            return ReadIfMatch(http);
        }

        return declare is ["*"] && http.Request.Headers.IfMatch.Count == 0
            ? null
            : new PreconditionOutcome(
                0,
                Problems.FromError(http, Mdm.Application.Common.ApplicationErrors.Validation.ExpectedVersionInvalid));
    }

    private static bool MatchesIfNoneMatch(HttpContext http, EntityTagHeaderValue current) =>
        http.Request.GetTypedHeaders().IfNoneMatch
            .Any(candidate => candidate.Equals(EntityTagHeaderValue.Any) || candidate.Compare(current, useStrongComparison: false));
}

namespace Mdm.Application.Common;

using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

/// <summary>
/// Cursor opaco (ADR-0261): base64url de <c>{v, k, f}</c>, con la última posición y la huella de los filtros. Uno ilegible, de otra
/// versión o de otra consulta no vale.
/// </summary>
internal static class OpaqueCursor
{
    private const int Version = 1;

    private sealed record Payload<T>(int V, T? K, string F)
        where T : class;

    public static string Write<T>(T last, string fingerprint)
        where T : class =>
        Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(new Payload<T>(Version, last, fingerprint)))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');

    /// <summary>La posición del cursor; nula si no vale para esa huella.</summary>
    public static T? Read<T>(string cursor, string fingerprint)
        where T : class
    {
        try
        {
            var base64 = cursor.Replace('-', '+').Replace('_', '/');
            var payload = JsonSerializer.Deserialize<Payload<T>>(Convert.FromBase64String(base64.PadRight((base64.Length + 3) / 4 * 4, '=')));
            return payload is { V: Version } && payload.F == fingerprint ? payload.K : null;
        }
        catch (Exception ex) when (ex is FormatException or JsonException)
        {
            return null;
        }
    }

    /// <summary>Huella de todo lo que filtra u ordena; quien llama quita antes lo que pagina.</summary>
    public static string FingerprintOf<T>(T filters) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(filters))))[..16];
}

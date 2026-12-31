using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.DependencyInjection;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>
/// Graba lo que la API recibe y responde en las pruebas extremo a extremo, para que <c>scripts/contraste-openapi.mjs</c> lo compare con
/// los contratos (D-094). Solo actúa si <see cref="FolderVariable"/> indica una carpeta; la pone <c>verify-local.sh</c>.
/// </summary>
internal sealed class TrafficRecorder(string folder) : DelegatingHandler
{
    public const string FolderVariable = "MDM_GRABAR_TRAFICO";

    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static readonly JsonSerializerOptions Options = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private static string? Folder => Environment.GetEnvironmentVariable(FolderVariable) is { Length: > 0 } folder ? folder : null;

    /// <summary>Un cliente que graba, si se pidió; si no, el normal.</summary>
    public static HttpClient CreateClient(WebApplicationFactory<Program> factory) =>
        Folder is { } folder ? factory.CreateDefaultClient(new TrafficRecorder(folder)) : factory.CreateClient();

    /// <summary>Las rutas que la API sirve, una por línea: el contraste exige un éxito en cada una.</summary>
    public static void WriteRoutes(WebApplicationFactory<Program> factory)
    {
        if (Folder is not { } folder)
        {
            return;
        }

        var routes = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .SelectMany(e => e.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods.Select(m => $"{m} {Template(e.RoutePattern)}") ?? [])
            .Order(StringComparer.Ordinal);
        Directory.CreateDirectory(folder);
        File.WriteAllLines(Path.Combine(folder, "rutas.txt"), routes);
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        // Antes de enviar: después, el contenido de la petición ya se consumió.
        var sent = IsJson(request.Content) ? await request.Content!.ReadAsStringAsync(cancellationToken) : null;
        var response = await base.SendAsync(request, cancellationToken);
        await response.Content.LoadIntoBufferAsync(cancellationToken);
        var line = JsonSerializer.Serialize(
            new
            {
                test = TestContext.Current.Test?.TestDisplayName,
                method = request.Method.Method,
                path = request.RequestUri!.AbsolutePath,
                request = sent,
                status = (int)response.StatusCode,
                contentType = response.Content.Headers.ContentType?.MediaType,
                headers = response.Headers.Concat(response.Content.Headers).Select(h => h.Key),
                response = await response.Content.ReadAsStringAsync(cancellationToken),
            },
            Options);
        await Gate.WaitAsync(cancellationToken);
        try
        {
            await File.AppendAllTextAsync(Path.Combine(folder, "intercambios.jsonl"), line + "\n", cancellationToken);
        }
        finally
        {
            Gate.Release();
        }

        return response;
    }

    private static bool IsJson(HttpContent? content) => content?.Headers.ContentType?.MediaType == "application/json";

    /// <summary>La ruta sin restricciones ni nombres de parámetro: <c>/geo/places/{}</c>.</summary>
    private static string Template(RoutePattern pattern) =>
        "/" + string.Join('/', pattern.PathSegments.Select(s => string.Concat(s.Parts.Select(p => p is RoutePatternLiteralPart literal ? literal.Content : "{}"))));
}

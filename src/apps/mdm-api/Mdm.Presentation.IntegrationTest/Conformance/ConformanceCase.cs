using System.Text.Json;
using System.Text.Json.Nodes;

namespace Mdm.Presentation.IntegrationTest.Conformance;

/// <summary>Lo que se espera de un paso: que salga bien, o el estado y el código del problema.</summary>
internal sealed record ConformanceExpectation(bool Ok, int? Status, string? Code, string? Field);

/// <summary>Una aserción sobre el resultado de un paso.</summary>
internal sealed record ConformanceCheck(string Path, JsonNode? EqualTo, JsonNode? Includes, int? Length);

/// <summary>Por qué un caso aún no se cumple, en qué lado y con qué código falla la API mientras tanto.</summary>
internal sealed record ConformancePending(string Side, string Gap, string Reason, string? ApiCode);

internal sealed record ConformanceStep(string Op, IReadOnlyList<JsonNode?> Args, ConformanceExpectation Expect)
{
    public string? Save { get; init; }

    public IReadOnlyList<ConformanceCheck> Check { get; init; } = [];
}

internal sealed record ConformanceCase(string Id, ConformancePending? Pending, IReadOnlyList<ConformanceStep> Steps)
{
    public bool IsPendingHere => Pending is { Side: "api" or "both" };
}

/// <summary>
/// Los casos que comparten el simulador y la API (<c>docs/03-construccion/casos-conformidad-mdm.json</c>). Ese archivo describe el formato.
/// </summary>
internal static class ConformanceFile
{
    private const string RelativePath = "docs/03-construccion/casos-conformidad-mdm.json";

    public static readonly Lazy<(int Version, IReadOnlyList<ConformanceCase> Cases)> Content = new(Read);

    private static (int Version, IReadOnlyList<ConformanceCase> Cases) Read()
    {
        var root = JsonNode.Parse(File.ReadAllText(Locate()))!;
        return (root["version"]!.GetValue<int>(), [.. root["cases"]!.AsArray().Select(c => ReadCase(c!))]);
    }

    private static string Locate()
    {
        for (var folder = new DirectoryInfo(AppContext.BaseDirectory); folder is not null; folder = folder.Parent)
        {
            var path = Path.Combine(folder.FullName, RelativePath);
            if (File.Exists(path))
            {
                return path;
            }
        }

        throw new FileNotFoundException("No se encuentra el archivo de casos de conformidad", RelativePath);
    }

    private static ConformanceCase ReadCase(JsonNode item) =>
        new(Text(item, "id")!, item["pending"].Deserialize<ConformancePending>(JsonSerializerOptions.Web), [.. item["steps"]!.AsArray().Select(s => ReadStep(s!))]);

    private static ConformanceStep ReadStep(JsonNode step)
    {
        var expect = step["expect"]!;
        return new(
            Text(step, "op")!,
            [.. step["args"]!.AsArray()],
            new(expect["ok"]?.GetValue<bool>() ?? false, expect["status"]?.GetValue<int>(), Text(expect, "code"), Text(expect, "field")))
        {
            Save = Text(step, "save"),
            Check = [.. (step["check"]?.AsArray() ?? []).Select(c => new ConformanceCheck(Text(c!, "path")!, c!["equals"], c["includes"], c["length"]?.GetValue<int>()))],
        };
    }

    private static string? Text(JsonNode node, string name) => node[name]?.GetValue<string>();
}

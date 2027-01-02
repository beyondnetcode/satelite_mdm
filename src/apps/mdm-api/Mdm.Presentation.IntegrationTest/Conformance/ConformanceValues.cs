using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Mdm.Presentation.IntegrationTest.Conformance;

/// <summary>Los valores de un caso: lo guardado en cada paso y las sustituciones <c>{u}</c>, <c>{n8}</c> y <c>{"$": "a.version"}</c>.</summary>
internal sealed partial class ConformanceValues(string suffix)
{
    private static int _number = Random.Shared.Next(10_000_000, 80_000_000);

    private readonly Dictionary<string, JsonNode?> _saved = new(StringComparer.Ordinal);

    public void Save(string name, JsonNode? value) => _saved[name] = value?.DeepClone();

    public JsonNode? Resolve(JsonNode? value) => value switch
    {
        JsonArray items => new JsonArray([.. items.Select(Resolve)]),
        JsonObject { Count: 1 } reference when reference["$"] is { } path => Saved(path.GetValue<string>()),
        JsonObject fields => new JsonObject(fields.Select(f => KeyValuePair.Create(f.Key, Resolve(f.Value)))),
        JsonValue text when text.TryGetValue<string>(out var s) => JsonValue.Create(Replace(s)),
        _ => value?.DeepClone(),
    };

    /// <summary><c>items.code</c> sobre un arreglo es la lista de los <c>code</c> de sus elementos.</summary>
    public static JsonNode? Pick(JsonNode? value, string path) => path.Split('.').Aggregate(value, Member);

    private static JsonNode? Member(JsonNode? node, string key) => node switch
    {
        JsonArray items => new JsonArray([.. items.Select(i => i?[key]?.DeepClone())]),
        JsonObject fields => fields[key],
        _ => null,
    };

    private JsonNode? Saved(string path)
    {
        var parts = path.Split('.', 2);
        return Pick(_saved[parts[0]], parts[1])?.DeepClone();
    }

    private string Replace(string text) =>
        EightDigits().Replace(text.Replace("{u}", suffix, StringComparison.Ordinal), _ => Interlocked.Increment(ref _number).ToString(CultureInfo.InvariantCulture));

    [GeneratedRegex(@"\{n8\}")]
    private static partial Regex EightDigits();
}

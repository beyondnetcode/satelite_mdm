using System.Text.Json.Nodes;
using Mdm.Presentation.IntegrationTest.EndToEnd;

namespace Mdm.Presentation.IntegrationTest.Conformance;

/// <summary>
/// La petición HTTP de cada operación de los casos, igual que la envía la web (<c>http-mdm-gateway.ts</c>): lo nulo del cuerpo y de la
/// consulta no viaja.
/// </summary>
internal static class ConformanceRoutes
{
    private const string Api = "/api/v1";
    private const string Roles = Api + "/catalogs/party-role-types";
    private const string Units = Api + "/catalogs/business-units";
    private const string Parties = Api + "/parties";
    private const string Countries = Api + "/geo/countries";

    private static readonly Dictionary<string, Func<IReadOnlyList<JsonNode?>, Call>> Routes = new(StringComparer.Ordinal)
    {
        ["createRoleType"] = a => Post(Roles, a[0]),
        ["getRoleType"] = a => Get($"{Roles}/{Segment(a[0])}"),
        ["changeRoleType"] = a => Write(HttpMethod.Put, $"{Roles}/{Segment(a[0])}", (a[1], a[2])),
        ["deactivateRoleType"] = a => Write(HttpMethod.Post, $"{Roles}/{Segment(a[0])}/deactivate", (a[1], a[2])),
        ["activateRoleType"] = a => Write(HttpMethod.Post, $"{Roles}/{Segment(a[0])}/activate", (a[1], a[2])),
        ["createBusinessUnit"] = a => Post(Units, a[0]),
        ["changeBusinessUnit"] = a => Write(HttpMethod.Put, $"{Units}/{Segment(a[0])}", (a[1], a[2])),
        ["deactivateBusinessUnit"] = a => Write(HttpMethod.Post, $"{Units}/{Segment(a[0])}/deactivate", (null, a[1])),
        ["assignBusinessUnit"] = a => Write(HttpMethod.Post, $"{Parties}/{Segment(a[0])}/business-units", (a[1], a[2])),
        ["searchBusinessUnitAssignments"] = a => Get($"{Api}/business-unit-assignments{Query(a[0])}"),
        ["registerParty"] = a => Post(Parties, a[0]),
        ["renameParty"] = a => Write(HttpMethod.Put, $"{Parties}/{Segment(a[0])}", (a[1], a[2])),
        ["listParties"] = a => Get($"{Parties}{Query(a[0])}"),
        ["openEstablishment"] = a => Write(HttpMethod.Post, $"{Parties}/{Segment(a[0])}/establishments", (a[1], a[2])),
        ["registerCountry"] = a => Post(Countries, a[0]),
        ["getTerritorialSchema"] = a => Get($"{Countries}/{Segment(a[0])}/territorial-schema"),
        ["deactivatePlace"] = a => Write(HttpMethod.Post, $"{Api}/geo/places/{Segment(a[0])}/deactivate", (a[1], a[2])),
    };

    /// <summary>Parámetros cuyo nombre en la consulta no es el del campo.</summary>
    private static readonly Dictionary<string, string> Renamed = new(StringComparer.Ordinal)
    {
        ["roleTypeCodes"] = "roleTypeCode",
        ["businessUnitCodes"] = "businessUnitCode",
    };

    public static Call For(string operation, IReadOnlyList<JsonNode?> args) =>
        Routes.TryGetValue(operation, out var route)
            ? route(args)
            : throw new InvalidOperationException($"Falta la ruta de {operation} en {nameof(ConformanceRoutes)}");

    private static Call Get(string url) => new(HttpMethod.Get, url);

    private static Call Post(string url, JsonNode? body) => new(HttpMethod.Post, url) { Body = Lean(body) };

    private static Call Write(HttpMethod method, string url, (JsonNode? Body, JsonNode? Version) sent) =>
        new(method, url) { Body = Lean(sent.Body), IfMatch = $"\"{sent.Version}\"" };

    private static string Segment(JsonNode? value) => Uri.EscapeDataString(value!.ToString());

    private static JsonNode? Lean(JsonNode? value) => value switch
    {
        JsonArray items => new JsonArray([.. items.Select(Lean)]),
        JsonObject fields => new JsonObject(fields.Where(f => f.Value is not null).Select(f => KeyValuePair.Create(f.Key, Lean(f.Value)))),
        _ => value?.DeepClone(),
    };

    private static string Query(JsonNode? query)
    {
        var pairs = query!.AsObject().SelectMany(f => Values(f.Value).Select(v => $"{Renamed.GetValueOrDefault(f.Key, f.Key)}={Uri.EscapeDataString(v)}"));
        return "?" + string.Join('&', pairs);
    }

    /// <summary>Como la web: una lista se repite, y lo nulo o <c>false</c> no viaja.</summary>
    private static IEnumerable<string> Values(JsonNode? value) => value switch
    {
        null => [],
        JsonArray items => items.SelectMany(Values),
        _ when value.ToJsonString() == "false" => [],
        _ => [value.ToString()],
    };
}

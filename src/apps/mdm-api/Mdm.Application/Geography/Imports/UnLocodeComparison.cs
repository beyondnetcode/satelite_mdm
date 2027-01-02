namespace Mdm.Application.Geography.Imports;

using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;

/// <summary>Un lugar de comercio que MDM ya tiene, con la versión que se comparó.</summary>
public sealed record KnownPort(Guid PlaceId, long Version, PublishedPort Port, bool IsActive, bool IsManual)
{
    /// <summary>¿Está activo el país o la división que lo contiene?</summary>
    public bool IsParentActive { get; init; } = true;
}

/// <summary>Contra qué se compara: los lugares de comercio y los países activos de MDM y, si el lote se acotó, el país.</summary>
public sealed record ImportScope(IReadOnlyDictionary<string, KnownPort> Ports, IReadOnlySet<string> Countries, string? CountryCode)
{
    /// <summary>Las líneas que se miran si el archivo ya se cargó antes; nulo si se mira entero.</summary>
    public IReadOnlySet<int>? OnlyLines { get; init; }

    /// <summary>Las líneas que fallaron al aplicarse en otra carga del mismo archivo: su cambio pide siempre decisión, porque quizá deshaga una corrección a mano.</summary>
    public IReadOnlySet<int> FailedLines { get; init; } = new HashSet<int>();

    public bool Includes(UnLocodeLine line)
    {
        ArgumentNullException.ThrowIfNull(line);
        return (CountryCode is null || line.Code is null || line.Code.StartsWith(CountryCode, StringComparison.Ordinal)) && OnlyLines?.Contains(line.Number) != false;
    }
}

/// <summary>Una diferencia calculada. <c>Before</c> y <c>After</c> llevan solo lo que cambia, con los nombres del contrato.</summary>
public sealed record PlannedDiff(DiffKind Kind, int LineNumber, string? Code)
{
    public KnownPort? Target { get; init; }

    public PublishedPort? Port { get; init; }

    public IReadOnlyDictionary<string, object?>? Before { get; init; }

    public IReadOnlyDictionary<string, object?>? After { get; init; }

    public bool RequiresDecision { get; init; }

    public string? Error { get; init; }
}

/// <summary>
/// Qué cambia una publicación de UN/LOCODE en MDM. Exigen decisión los cambios de nombre oficial, una reactivación, un lugar cargado a
/// mano que UNECE ya publica, toda baja y, al repetir un archivo, lo que falló al aplicarse. Una baja solo se propone en los países que trae el archivo: subir una parte no da de baja al resto.
/// </summary>
public static class UnLocodeComparison
{
    /// <summary>Por qué no se reactiva un lugar que cuelga de otro desactivado.</summary>
    public const string InactiveParent = "El país o la división de este lugar está desactivado en MDM.";

    private const string OfficialName = "officialName";
    private const string Status = "status";
    private const string Origin = "origin";

    private static readonly string[] Sensitive = [OfficialName, Status, Origin];

    public static IEnumerable<PlannedDiff> Compare(UnLocodeContent content, ImportScope scope)
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(scope);
        var lines = content.Lines.Where(scope.Includes).ToList();
        var diffs = LineDiffs(lines, scope).Concat(UnknownCountries(lines, scope));

        // Con parte de las líneas no se sabe qué dejó de publicarse: un archivo repetido nunca propone bajas (D-126).
        return scope.OnlyLines is null ? diffs.Concat(Removals(lines, scope)) : diffs;
    }

    private static IEnumerable<PlannedDiff> LineDiffs(IEnumerable<UnLocodeLine> lines, ImportScope scope)
    {
        foreach (var line in lines.Where(l => l.Port is null || scope.Countries.Contains(l.Port.CountryCode)))
        {
            if (line.Port is null)
            {
                yield return new PlannedDiff(DiffKind.Error, line.Number, line.Code) { Error = line.Error };
            }
            else if (!scope.Ports.TryGetValue(line.Port.Code, out var known))
            {
                yield return new PlannedDiff(DiffKind.Added, line.Number, line.Code) { Port = line.Port, After = ValuesOf(line.Port) };
            }
            else if (known is { IsActive: false, IsParentActive: false })
            {
                // Cargarlo lo reactivaría bajo un lugar desactivado, y al aplicarlo fallaría siempre.
                yield return new PlannedDiff(DiffKind.Error, line.Number, line.Code) { Error = InactiveParent };
            }
            else if (Changed(known, line.Port) is { } diff)
            {
                yield return diff with { LineNumber = line.Number, RequiresDecision = diff.RequiresDecision || scope.FailedLines.Contains(line.Number) };
            }
        }
    }

    /// <summary>Un aviso por país y no uno por lugar: lo que falta es el país.</summary>
    private static IEnumerable<PlannedDiff> UnknownCountries(IEnumerable<UnLocodeLine> lines, ImportScope scope) => lines
        .Where(l => l.Port is not null && !scope.Countries.Contains(l.Code![..2]))
        .GroupBy(l => l.Code![..2], StringComparer.Ordinal)
        .Select(g => new PlannedDiff(DiffKind.Error, g.First().Number, null) { Error = $"MDM no tiene activo el país {g.Key}: no se cargan sus {g.Count()} lugares." });

    private static IEnumerable<PlannedDiff> Removals(IReadOnlyList<UnLocodeLine> lines, ImportScope scope)
    {
        // Una línea ilegible también cuenta como publicada: un error de lectura no da de baja un puerto.
        var published = lines.Select(l => l.Code).OfType<string>().ToHashSet(StringComparer.Ordinal);
        var countries = published.Select(c => c[..2]).ToHashSet(StringComparer.Ordinal);
        return scope.Ports.Values
            .Where(k => k is { IsActive: true, IsManual: false } && countries.Contains(k.Port.CountryCode) && !published.Contains(k.Port.Code))
            .OrderBy(k => k.Port.Code, StringComparer.Ordinal)
            .Select(k => new PlannedDiff(DiffKind.Removed, 0, k.Port.Code)
            {
                Target = k,
                Before = new Dictionary<string, object?> { [Status] = PlaceStatus.Active.Name },
                After = new Dictionary<string, object?> { [Status] = PlaceStatus.Inactive.Name },
                RequiresDecision = true,
            });
    }

    private static PlannedDiff? Changed(KnownPort known, PublishedPort published)
    {
        var (current, next) = (ValuesOf(known), ValuesOf(published));
        var fields = next.Keys.Where(f => !Same(current[f], next[f])).ToList();
        if (fields.Count == 0 && known.Port.PlainName == published.PlainName)
        {
            return null;
        }

        return new PlannedDiff(DiffKind.Changed, 0, published.Code)
        {
            Target = known,
            Port = published,
            Before = fields.ToDictionary(f => f, f => current[f]),
            After = fields.ToDictionary(f => f, f => next[f]),
            RequiresDecision = fields.Exists(Sensitive.Contains),
        };
    }

    private static Dictionary<string, object?> ValuesOf(KnownPort known)
    {
        var values = ValuesOf(known.Port);
        values[Status] = (known.IsActive ? PlaceStatus.Active : PlaceStatus.Inactive).Name;
        values[Origin] = (known.IsManual ? TradeOrigin.Manual : TradeOrigin.Unece).Name;
        return values;
    }

    private static Dictionary<string, object?> ValuesOf(PublishedPort port) => new(StringComparer.Ordinal)
    {
        [OfficialName] = port.Name,
        ["countryCode"] = port.CountryCode,
        ["functions"] = TradeFunction.NamesOf(port.Functions),
        ["uneceStatus"] = port.Status,
        ["uneceStatusDate"] = port.StatusDate,
        ["iataCode"] = port.Iata,
        ["latitude"] = port.Latitude,
        ["longitude"] = port.Longitude,
        [Origin] = TradeOrigin.Unece.Name,
        [Status] = PlaceStatus.Active.Name,
    };

    private static bool Same(object? a, object? b) =>
        a is IReadOnlyList<string> first && b is IReadOnlyList<string> second ? first.SequenceEqual(second) : Equals(a, b);
}

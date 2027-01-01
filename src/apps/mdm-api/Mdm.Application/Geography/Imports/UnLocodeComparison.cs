namespace Mdm.Application.Geography.Imports;

using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;

/// <summary>Un lugar de comercio que MDM ya tiene, con la versión que se comparó.</summary>
public sealed record KnownPort(Guid PlaceId, long Version, PublishedPort Port, bool IsActive, bool IsManual);

/// <summary>Contra qué se compara: los lugares de comercio y los países activos de MDM y, si el lote se acotó, el país.</summary>
public sealed record ImportScope(IReadOnlyDictionary<string, KnownPort> Ports, IReadOnlySet<string> Countries, string? CountryCode);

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
/// mano que UNECE ya publica y toda baja. Una baja solo se propone en los países que trae el archivo: subir una parte no da de baja al resto.
/// </summary>
public static class UnLocodeComparison
{
    private const int MaxNamedCodes = 10;
    private const string OfficialName = "officialName";
    private const string Status = "status";
    private const string Origin = "origin";

    private static readonly string[] Sensitive = [OfficialName, Status, Origin];

    public static IEnumerable<PlannedDiff> Compare(UnLocodeContent content, ImportScope scope)
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(scope);
        var lines = content.Lines.Where(l => scope.CountryCode is null || l.Code is null || l.Code.StartsWith(scope.CountryCode, StringComparison.Ordinal)).ToList();
        return LineDiffs(lines, scope).Concat(HeldPorts(lines, scope)).Concat(HeldStatuses(lines, scope)).Concat(UnknownCountries(lines, scope)).Concat(Removals(lines, scope));
    }

    private static IEnumerable<PlannedDiff> LineDiffs(IEnumerable<UnLocodeLine> lines, ImportScope scope)
    {
        foreach (var line in lines.Where(l => l.HeldStatus is null && (l.Port is null || scope.Countries.Contains(l.Port.CountryCode))))
        {
            if (line.Port is null)
            {
                yield return new PlannedDiff(DiffKind.Error, line.Number, line.Code) { Error = line.Error };
            }
            else if (!scope.Ports.TryGetValue(line.Port.Code, out var known))
            {
                yield return new PlannedDiff(DiffKind.Added, line.Number, line.Code) { Port = line.Port, After = ValuesOf(line.Port) };
            }
            else if (Changed(known, line.Port) is { } diff)
            {
                yield return diff with { LineNumber = line.Number };
            }
        }
    }

    /// <summary>Un puerto que MDM ya tiene sale con su código: conserva un estado que UNECE ya no publica, y quien revisa debe saber cuál es.</summary>
    private static IEnumerable<PlannedDiff> HeldPorts(IEnumerable<UnLocodeLine> lines, ImportScope scope) => lines
        .Where(l => l.HeldStatus is not null && scope.Ports.ContainsKey(l.Code!))
        .Select(l => new PlannedDiff(DiffKind.Error, l.Number, l.Code) { Error = ConsequenceOf(l.HeldStatus!, scope.Ports[l.Code!]) });

    private static string ConsequenceOf(string held, KnownPort known)
    {
        var status = known.IsActive ? PlaceStatus.Active : PlaceStatus.Inactive;
        var usable = UnLocode.IsUsableInTradeDocuments(status, GeographyLiterals.Find<UneceStatus>(known.Port.Status)!, known.Port.Functions);
        return $"UNECE lo publica {HeldUneceStatus.Describe(held)}, que MDM aún no guarda. Conserva en MDM el estado anterior, «{known.Port.Status}», "
            + (usable ? "y sigue como válido para documentos." : "y sigue sin ser válido para documentos.");
    }

    /// <summary>Un aviso por estado y no uno por lugar: lo que falta es que MDM pueda guardarlo. Nombra los primeros para poder buscarlos.</summary>
    private static IEnumerable<PlannedDiff> HeldStatuses(IEnumerable<UnLocodeLine> lines, ImportScope scope) => lines
        .Where(l => l.HeldStatus is not null && scope.Countries.Contains(l.Code![..2]) && !scope.Ports.ContainsKey(l.Code))
        .GroupBy(l => l.HeldStatus!, StringComparer.Ordinal)
        .OrderBy(g => g.First().Number)
        .Select(g => new PlannedDiff(DiffKind.Error, g.First().Number, null)
        {
            Error = $"MDM aún no guarda lugares {HeldUneceStatus.Describe(g.Key)}. Sin cargar: {g.Count()} ({NamesOf([.. g.Select(l => l.Code!)])}).",
        });

    private static string NamesOf(IReadOnlyList<string> codes) =>
        string.Join(", ", codes.Take(MaxNamedCodes)) + (codes.Count > MaxNamedCodes ? "…" : string.Empty);

    /// <summary>Un aviso por país y no uno por lugar: lo que falta es el país.</summary>
    private static IEnumerable<PlannedDiff> UnknownCountries(IEnumerable<UnLocodeLine> lines, ImportScope scope) => lines
        .Where(l => l.IsReadable && !scope.Countries.Contains(l.Code![..2]))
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

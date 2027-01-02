namespace Mdm.Application.Geography.Imports;

using Mdm.Application.Geography.Imports.Abstractions;

/// <summary>Las veces anteriores: los lotes de la fuente que siguen en pie y, de los que ya cargaron ese archivo, las líneas que no se cargaron.</summary>
public sealed record EarlierUploads(IReadOnlyList<EarlierImport> Imports, IReadOnlyDictionary<Guid, IReadOnlyList<UnloadedLine>> UnloadedLines)
{
    public static async Task<EarlierUploads> LoadAsync(IGeoImportRepository imports, IReadOnlyList<EarlierImport> earlier, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(imports);
        var loads = earlier.Where(i => i is { IsSameFile: true, IsFinished: true }).Select(i => i.Id).ToList();
        return new EarlierUploads(earlier, await imports.ListUnloadedLinesAsync(loads, ct).ConfigureAwait(false));
    }
}

/// <summary>
/// Qué queda por cargar de un archivo ya aplicado (D-126). Con esta regla se admite otra vez y con ella se compara: el lote nuevo solo mira lo que
/// quedó fuera, porque en lo demás solo podría deshacer correcciones hechas a mano o volver a proponer lo que alguien excluyó.
/// </summary>
public static class RepeatedFile
{
    /// <summary>¿Se puede cargar ahora algo de lo que quedó fuera, porque MDM aprendió a leerlo o porque ya tiene su país?</summary>
    public static bool BringsSomethingNew(UnLocodeContent content, ImportScope scope)
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(scope);
        return content.Lines.Any(l => l.Port is not null && scope.Includes(l) && scope.Countries.Contains(l.Port.CountryCode));
    }

    /// <summary>
    /// Las líneas que dejaron fuera todas las cargas del archivo que miraron su país, se puedan cargar ya o no: las que aún no, vuelven a quedar
    /// anotadas. Nada de un país que ya tiene aprobada una edición posterior: cargar la anterior encima le devolvería datos viejos.
    /// </summary>
    public static IReadOnlySet<int> LinesLeftOut(UnLocodeContent content, EarlierUploads earlier)
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(earlier);
        return content.Lines.GroupBy(l => l.Code?[..2], l => l.Number).SelectMany(g => LeftOutOf(g.Key, [.. g], earlier)).ToHashSet();
    }

    private static IEnumerable<int> LeftOutOf(string? country, HashSet<int> lines, EarlierUploads earlier)
    {
        // Una línea cuyo código no se puede leer no dice su país: la miraron todas las cargas.
        var covering = earlier.Imports.Where(i => i.CountryCode is null || country is null || i.CountryCode == country).ToList();
        var loads = covering.Where(i => i is { IsSameFile: true, IsFinished: true }).OrderBy(i => i.UploadedAt).ToList();
        if (loads.Count == 0 || covering.Exists(i => i is { IsSameFile: false, IsApproved: true } && i.DataCutoffDate > loads[^1].DataCutoffDate))
        {
            return [];
        }

        var unloaded = loads.ConvertAll(l => Expand(earlier.UnloadedLines.GetValueOrDefault(l.Id, []), lines));
        return lines.Where(n => unloaded.TrueForAll(u => u.Contains(n)));
    }

    /// <summary>El aviso de un país que faltaba lleva solo su primera línea: con él quedaron fuera todas.</summary>
    private static HashSet<int> Expand(IReadOnlyList<UnloadedLine> unloaded, HashSet<int> lines) =>
        unloaded.Any(u => u.IsWholeCountry && lines.Contains(u.Number)) ? lines : unloaded.Select(u => u.Number).ToHashSet();
}

namespace Mdm.Application.Geography.Imports;

using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Domain.Geography.Imports;

/// <summary>Las veces anteriores: los lotes de la fuente que siguen en pie y, de los que ya cargaron ese archivo, las líneas que no se cargaron o fallaron al aplicarse.</summary>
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
/// Qué queda por cargar de un archivo ya aplicado (D-126, D-131). Con esta regla se admite otra vez y con ella se compara: el lote nuevo solo mira lo que
/// quedó fuera, porque en lo demás solo podría deshacer correcciones hechas a mano o volver a proponer lo que alguien excluyó.
/// </summary>
public static class RepeatedFile
{
    /// <summary>De las líneas del alcance, las que se saben leer y tienen su país activo: las únicas que podrían cargar algo.</summary>
    public static IEnumerable<UnLocodeLine> Loadable(UnLocodeContent content, ImportScope scope)
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(scope);
        return content.Lines.Where(l => l.Port is not null && scope.Includes(l) && scope.Countries.Contains(l.Port.CountryCode));
    }

    /// <summary>¿Se puede cargar ahora algo del alcance? No, si MDM ya lo tiene igual o si lo que lo impidió sigue ahí: el lote nacería sin nada que aplicar.</summary>
    public static bool BringsSomethingNew(UnLocodeContent content, ImportScope scope) => UnLocodeComparison.Compare(content, scope).Any(d => d.Kind != DiffKind.Error);

    /// <summary>
    /// Las líneas que dejaron fuera todas las cargas del archivo que miraron su país, y las de un país que no miró ninguna. Se puedan cargar ya o no:
    /// las que aún no, vuelven a quedar anotadas. Nada de un país que ya tiene aprobada una edición posterior: cargar la anterior encima le devolvería datos viejos.
    /// </summary>
    public static IReadOnlySet<int> LinesLeftOut(UnLocodeContent content, EarlierUploads earlier)
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(earlier);
        return content.Lines.GroupBy(l => l.Code?[..2], l => l.Number).SelectMany(g => LeftOutOf(g.Key, [.. g], earlier)).ToHashSet();
    }

    /// <summary>Las líneas que fallaron al aplicarse en alguna de las cargas anteriores del archivo.</summary>
    public static IReadOnlySet<int> LinesThatFailed(EarlierUploads earlier)
    {
        ArgumentNullException.ThrowIfNull(earlier);
        return earlier.UnloadedLines.Values.SelectMany(l => l).Where(l => l.IsFailure).Select(l => l.Number).ToHashSet();
    }

    /// <summary>
    /// ¿Se aprobó ya, de ese país, una edición posterior a la del archivo repetido? Falso si el archivo no se había cargado antes. Se pregunta al subir,
    /// al comparar y al aprobar: la posterior puede aprobarse mientras el lote repetido está en revisión.
    /// </summary>
    public static bool IsSuperseded(string? country, IReadOnlyList<EarlierImport> imports)
    {
        ArgumentNullException.ThrowIfNull(imports);
        var last = imports.Where(i => i is { IsSameFile: true, IsFinished: true }).MaxBy(i => i.UploadedAt);
        return last is not null && imports.Any(i => i is { IsSameFile: false, IsApproved: true } && Covers(i, country) && i.DataCutoffDate > last.DataCutoffDate);
    }

    /// <summary>Una línea cuyo código no se puede leer no dice su país: la miraron todas las cargas.</summary>
    private static bool Covers(EarlierImport import, string? country) => import.CountryCode is null || country is null || import.CountryCode == country;

    private static IEnumerable<int> LeftOutOf(string? country, HashSet<int> lines, EarlierUploads earlier)
    {
        var loads = earlier.Imports.Where(i => i is { IsSameFile: true, IsFinished: true } && Covers(i, country)).ToList();
        if (IsSuperseded(country, earlier.Imports))
        {
            return [];
        }

        // Si todas las cargas se acotaron a otros países, nadie miró este: queda entero por cargar.
        var unloaded = loads.ConvertAll(l => Expand(earlier.UnloadedLines.GetValueOrDefault(l.Id, []), lines));
        return lines.Where(n => unloaded.TrueForAll(u => u.Contains(n)));
    }

    /// <summary>El aviso de un país que faltaba lleva solo su primera línea: con él quedaron fuera todas.</summary>
    private static HashSet<int> Expand(IReadOnlyList<UnloadedLine> unloaded, HashSet<int> lines) =>
        unloaded.Any(u => u.IsWholeCountry && lines.Contains(u.Number)) ? lines : unloaded.Select(u => u.Number).ToHashSet();
}

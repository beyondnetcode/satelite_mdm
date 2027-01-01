namespace Mdm.Application.Geography.Imports;

using Mdm.Application.Geography.Imports.Abstractions;

/// <summary>Lo que MDM sabe de las veces anteriores: los lotes de la fuente, sus líneas que no se cargaron y los países que tiene activos.</summary>
public sealed record EarlierUploads(
    IReadOnlyList<EarlierImport> Imports, IReadOnlyDictionary<Guid, IReadOnlySet<int>> UnloadedLines, IReadOnlySet<string> ActiveCountries);

/// <summary>
/// Cuándo se admite otra vez un archivo ya aplicado: cuando MDM puede cargar ahora una línea que la última vez dejó fuera, porque aprendió a
/// leerla o porque ya tiene su país (D-126). Si no, es una repetición. Tampoco se admite por una línea de un país que ya tiene una edición
/// posterior: cargar la anterior encima le devolvería datos viejos.
/// </summary>
public static class RepeatedFile
{
    public static bool BringsSomethingNew(UnLocodeContent content, string? countryCode, EarlierUploads earlier)
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(earlier);
        return content.Lines
            .Where(l => l.Port is not null)
            .GroupBy(l => l.Port!.CountryCode, l => l.Number, StringComparer.Ordinal)
            .Where(g => (countryCode is null || countryCode == g.Key) && earlier.ActiveCountries.Contains(g.Key))
            .Any(g => PendingLines(g.Key, earlier).Overlaps(g));
    }

    /// <summary>Las líneas que dejó fuera la última carga del archivo que miró ese país; ninguna si después llegó otra edición.</summary>
    private static IReadOnlySet<int> PendingLines(string country, EarlierUploads earlier)
    {
        var covering = earlier.Imports.Where(i => i.CountryCode is null || i.CountryCode == country).ToList();
        var last = covering.Where(i => i.IsSameFile).MaxBy(i => i.UploadedAt);
        return last is not null && !covering.Exists(i => i.DataCutoffDate > last.DataCutoffDate) && earlier.UnloadedLines.TryGetValue(last.Id, out var lines)
            ? lines
            : new HashSet<int>();
    }
}

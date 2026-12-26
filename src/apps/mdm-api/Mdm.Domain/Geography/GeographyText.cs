using System.Globalization;
using System.Text;

namespace Mdm.Domain.Geography;

/// <summary>Normalización de nombres y códigos de lugares (API-MDM-003 §2): la misma al guardar y al buscar.</summary>
public static class GeographyText
{
    /// <summary>Sin diacríticos, en mayúsculas y con los espacios colapsados: «Áncash» → «ANCASH», «Ñuñoa» → «NUNOA».</summary>
    public static string NormalizeName(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        var letters = name.Normalize(NormalizationForm.FormD).Where(c =>
            CharUnicodeInfo.GetUnicodeCategory(c) is not (UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark));
        return string.Join(' ', string.Concat(letters).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToUpperInvariant();
    }

    /// <summary>En mayúsculas y sin ningún espacio: «PE CLL» → «PECLL».</summary>
    public static string NormalizeCode(string value)
    {
        ArgumentNullException.ThrowIfNull(value);
        return string.Concat(value.Where(c => !char.IsWhiteSpace(c))).ToUpperInvariant();
    }

    /// <summary>
    /// ¿Encuentra <paramref name="term"/> a <paramref name="name"/>? Los dos ya normalizados. Por prefijo vale el comienzo de
    /// cualquier palabra: «MIRAFLORES» y «SAN JUAN DE MIRAFLORES» responden a «MIRA».
    /// </summary>
    public static bool Matches(string name, string term, bool contains)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(term);
        return contains
            ? name.Contains(term, StringComparison.Ordinal)
            : name.StartsWith(term, StringComparison.Ordinal) || name.Contains(' ' + term, StringComparison.Ordinal);
    }
}

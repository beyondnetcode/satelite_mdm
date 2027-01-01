using System.Text.RegularExpressions;

namespace Mdm.Domain.Geography.Places;

/// <summary>
/// El tramo de ruta de una localidad, que no tiene código: sale de su nombre, en mayúsculas, sin tildes y con guiones. Si otro lugar del mismo
/// padre ya lo usa, lleva <c>-2</c>, <c>-3</c>…
/// </summary>
public static partial class LocalitySegment
{
    public const int MaxLength = 35;

    /// <summary>De un nombre sin letras ni cifras latinas.</summary>
    private const string Fallback = "LOCALIDAD";

    public static string Of(string name)
    {
        var slug = Fit(Others().Replace(GeographyText.NormalizeName(name), "-").TrimStart('-'), MaxLength);
        return slug.Length == 0 ? Fallback : slug;
    }

    /// <summary>El primero libre. Uno que parece un UN/LOCODE del país no se usa: chocaría con ese puerto cuando llegara.</summary>
    public static string FirstFree(string segment, IReadOnlyCollection<string> taken, string countryCode)
    {
        ArgumentNullException.ThrowIfNull(segment);
        ArgumentNullException.ThrowIfNull(taken);
        var isLikePort = segment.StartsWith(countryCode, StringComparison.Ordinal) && GeoPlace.IsUnLocode(segment);
        return !isLikePort && !taken.Contains(segment) ? segment : Enumerable.Range(2, taken.Count + 1).Select(WithNumber).First(s => !taken.Contains(s));

        string WithNumber(int number)
        {
            var suffix = $"-{number}";
            return Fit(segment, MaxLength - suffix.Length) + suffix;
        }
    }

    private static string Fit(string segment, int length) => segment[..Math.Min(segment.Length, length)].Trim('-');

    [GeneratedRegex("[^A-Z0-9]+", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex Others();
}

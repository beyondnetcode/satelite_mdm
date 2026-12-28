using System.Text.RegularExpressions;

namespace Mdm.Infrastructure.Geocoding;

/// <summary>
/// Sección <c>Geocoding:Amazon</c> (ADR-MDM-004 D7). Sin región y clave la geocodificación está apagada. La clave es un secreto: llega por el
/// entorno (<c>Geocoding__Amazon__ApiKey</c>), nunca por el repositorio.
/// </summary>
public sealed partial class GeocodingOptions
{
    public const string Section = "Geocoding:Amazon";

    public string? Region { get; set; }

    public string? ApiKey { get; set; }

    public bool Enabled => !string.IsNullOrWhiteSpace(Region) && !string.IsNullOrWhiteSpace(ApiKey);

    /// <summary>La región forma parte del nombre del servidor: con otra forma se falla al arrancar, no se envía nada.</summary>
    public Uri Endpoint => RegionPattern().IsMatch(Region ?? string.Empty)
        ? new UriBuilder(Uri.UriSchemeHttps, $"places.geo.{Region}.amazonaws.com").Uri
        : throw new InvalidOperationException($"'{Section}:Region' no es una región de AWS.");

    [GeneratedRegex("^[a-z]{2}(-[a-z]+)+-[0-9]$", RegexOptions.CultureInvariant)]
    private static partial Regex RegionPattern();
}

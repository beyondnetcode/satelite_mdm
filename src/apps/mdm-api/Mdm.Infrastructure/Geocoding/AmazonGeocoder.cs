using System.Net.Http.Json;
using System.Text.Json;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Locations.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Microsoft.Extensions.Logging;

namespace Mdm.Infrastructure.Geocoding;

/// <summary>
/// Geocodificador de Amazon Location, operación <c>Geocode</c> de Places v2 (ADR-MDM-004). Cada petición declara <c>IntendedUse: Storage</c>:
/// sin eso sus condiciones no dejan guardar el resultado. Ni la dirección ni la clave se registran.
/// </summary>
internal sealed partial class AmazonGeocoder(HttpClient http, GeocodingOptions options, ILogger<AmazonGeocoder> logger) : IGeocoder
{
    /// <summary>Su fila en <c>mdm_geo.SourceLicenses</c>, que inserta la migración <c>Geocodificacion</c>.</summary>
    public const string Source = "AMAZON_LOCATION";

    /// <summary>Máximo de <c>QueryText</c>.</summary>
    private const int MaxText = 200;
    private const int MaxLabel = 200;
    private const int MaxProposals = 5;

    /// <summary>Desde localidad hacia abajo: el punto de una región no sitúa una puerta.</summary>
    private static readonly string[] PlaceTypes = ["PointAddress", "InterpolatedAddress", "SecondaryAddress", "Street", "Intersection", "Locality", "PostalCode"];

    /// <summary>Lo que responde y con cuánto detalle sitúa. El centro de una calle no es la puerta: vale como localidad.</summary>
    private static readonly Dictionary<string, (GeoPrecision Precision, bool Estimated)> Precisions = new(StringComparer.Ordinal)
    {
        ["PointAddress"] = (GeoPrecision.Address, false),
        ["SecondaryAddress"] = (GeoPrecision.Address, false),
        ["InterpolatedAddress"] = (GeoPrecision.Address, true),
        ["InferredSecondaryAddress"] = (GeoPrecision.Address, true),
        ["Street"] = (GeoPrecision.Locality, false),
        ["Intersection"] = (GeoPrecision.Locality, false),
        ["Locality"] = (GeoPrecision.Locality, false),
        ["PostalCode"] = (GeoPrecision.Locality, false),
    };

    /// <summary>Los nombres del proveedor van con mayúscula inicial, como las propiedades.</summary>
    private static readonly JsonSerializerOptions Json = new();

    public string? SourceCode => Source;

    /// <summary>Un cliente para toda la vida del proceso: renueva conexiones y no sigue redirecciones, que llevarían la clave a otro sitio.</summary>
    public static HttpClient CreateClient(GeocodingOptions options, HttpMessageHandler? handler = null)
    {
        ArgumentNullException.ThrowIfNull(options);
        return new HttpClient(handler ?? new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(5), AllowAutoRedirect = false })
        {
            BaseAddress = options.Endpoint,
            Timeout = TimeSpan.FromSeconds(5),
            MaxResponseContentBufferSize = 1024 * 1024,
        };
    }

    public async Task<Result<IReadOnlyList<PointProposalDto>>> ProposeAsync(GeocodeRequest request, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(request);
        try
        {
            using var response = await http.PostAsJsonAsync("v2/geocode?key=" + Uri.EscapeDataString(options.ApiKey!), BodyOf(request), Json, ct).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode)
            {
                Rejected(logger, (int)response.StatusCode);
                return Unavailable();
            }

            var found = await response.Content.ReadFromJsonAsync<Reply>(Json, ct).ConfigureAwait(false);
            return Result<IReadOnlyList<PointProposalDto>>.Success(
                [.. (found?.ResultItems ?? []).Where(i => IsIn(i, request.CountryCode)).Select(ProposalOf).OfType<PointProposalDto>().Take(MaxProposals)]);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            // Solo el tipo: el mensaje podría citar la petición.
            Failed(logger, ex.GetType().Name);
            return Unavailable();
        }
    }

    private static Query BodyOf(GeocodeRequest request) => new(
        request.Text.Length <= MaxText ? request.Text : request.Text[..MaxText],
        new Filter([request.CountryCode], PlaceTypes),
        MaxProposals,
        "Storage");

    private static bool IsIn(Item item, string countryCode) => item.Address?.Country?.Code2 == countryCode;

    /// <summary>Nulo si no trae una posición utilizable. El proveedor la da como longitud y latitud.</summary>
    private static PointProposalDto? ProposalOf(Item item)
    {
        if (!Precisions.TryGetValue(item.PlaceType ?? string.Empty, out var match) || item.Position is not [var longitude, var latitude] || !IsOnEarth(latitude, longitude))
        {
            return null;
        }

        var label = item.Title ?? string.Empty;
        return new PointProposalDto(
            decimal.Round(latitude, GeoPoint.Decimals), decimal.Round(longitude, GeoPoint.Decimals), match.Precision.Name, label.Length <= MaxLabel ? label : label[..MaxLabel])
        {
            Confidence = item.MatchScores?.Overall is { } score ? decimal.Round(decimal.Clamp(score, 0, 1), 2) : null,
            IsEstimated = match.Estimated,
        };
    }

    private static bool IsOnEarth(decimal latitude, decimal longitude) =>
        Math.Abs(latitude) <= GeoPoint.MaxLatitude && Math.Abs(longitude) <= GeoPoint.MaxLongitude;

    private static Result<IReadOnlyList<PointProposalDto>> Unavailable() => Result<IReadOnlyList<PointProposalDto>>.Failure(GeocodingErrors.Unavailable);

    [LoggerMessage(Level = LogLevel.Warning, Message = "El geocodificador respondió {Status}.")]
    private static partial void Rejected(ILogger logger, int status);

    [LoggerMessage(Level = LogLevel.Warning, Message = "No se pudo consultar al geocodificador: {Error}.")]
    private static partial void Failed(ILogger logger, string error);

#pragma warning disable S107 // Son los cuerpos de la petición y de la respuesta del proveedor.
    private sealed record Query(string QueryText, Filter Filter, int MaxResults, string IntendedUse);

    private sealed record Item(string? PlaceType, string? Title, decimal[]? Position, Address? Address, Scores? MatchScores);
#pragma warning restore S107

    private sealed record Filter(string[] IncludeCountries, string[] IncludePlaceTypes);

    private sealed record Reply(Item[]? ResultItems);

    private sealed record Address(Country? Country);

    private sealed record Country(string? Code2);

    private sealed record Scores(decimal? Overall);
}

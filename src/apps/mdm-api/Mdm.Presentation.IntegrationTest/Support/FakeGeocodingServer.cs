using System.Net;
using Mdm.Infrastructure.Geocoding;
using Microsoft.Extensions.Logging.Abstractions;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>
/// El adaptador real de Amazon Location con el servidor simulado: ninguna prueba sale a la red. Encuentra una puerta en el Callao; si la
/// dirección dice «caído», falla.
/// </summary>
internal sealed class FakeGeocodingServer : HttpMessageHandler
{
    public static AmazonGeocoder CreateGeocoder()
    {
        var options = new GeocodingOptions { Region = "sa-east-1", ApiKey = "clave-de-prueba" };
        return new AmazonGeocoder(AmazonGeocoder.CreateClient(options, new FakeGeocodingServer()), options, NullLogger<AmazonGeocoder>.Instance);
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = await request.Content!.ReadAsStringAsync(cancellationToken);
        return body.Contains("caido", StringComparison.Ordinal)
            ? new HttpResponseMessage(HttpStatusCode.InternalServerError)
            : new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    """{"ResultItems":[{"PlaceType":"PointAddress","Title":"Av. Argentina 100, Callao","Position":[-77.13,-12.05],"Address":{"Country":{"Code2":"PE"}},"MatchScores":{"Overall":1}}]}"""),
            };
    }
}

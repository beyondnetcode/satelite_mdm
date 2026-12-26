using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Locations.DTOs;
using Mdm.Domain.Locations;
using Mdm.Infrastructure.Geocoding;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Mdm.Infrastructure.Test.Geocoding;

/// <summary>El adaptador de Amazon Location contra un servidor simulado (ADR-MDM-004). Ninguna prueba llama al proveedor.</summary>
public sealed class AmazonGeocoderTest
{
    private const string Key = "clave-de-prueba";

    private static readonly GeocodeRequest Request = new("PE", "Av. Argentina 100, Callao");

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static string ItemOf(string type, string position = "[-77.13456789, -12.05612345]", string country = "PE") =>
        $$$"""{"PlaceType":"{{{type}}}","Title":"Av. Argentina 100, Callao, Perú","Position":{{{position}}},"Address":{"Country":{"Code2":"{{{country}}}"}},"MatchScores":{"Overall":0.987}}""";

    private static string ReplyWith(params string[] items) => $$"""{"ResultItems":[{{string.Join(',', items)}}]}""";

    private static (AmazonGeocoder Geocoder, Server Server, LogSpy Log) Create(Func<HttpResponseMessage> respond)
    {
        var options = new GeocodingOptions { Region = "sa-east-1", ApiKey = Key };
        var (server, log) = (new Server(respond), new LogSpy());
        return (new AmazonGeocoder(AmazonGeocoder.CreateClient(options, server), options, log), server, log);
    }

    private static HttpResponseMessage Ok(string body) => new(HttpStatusCode.OK) { Content = new StringContent(body) };

    private static async Task<IReadOnlyList<PointProposalDto>> ProposeAsync(string reply) =>
        (await Create(() => Ok(reply)).Geocoder.ProposeAsync(Request, Ct)).Value;

    [Fact]
    public async Task Pide_siempre_un_resultado_que_se_pueda_guardar_y_solo_de_ese_pais()
    {
        var (geocoder, server, _) = Create(() => Ok(ReplyWith()));

        (await geocoder.ProposeAsync(Request with { Text = new string('a', 300) }, Ct)).Value.Should().BeEmpty();

        server.Url.Should().Be(new Uri("https://places.geo.sa-east-1.amazonaws.com/v2/geocode?key=" + Key));
        var body = JsonDocument.Parse(server.Body!).RootElement;
        body.GetProperty("IntendedUse").GetString().Should().Be("Storage");
        body.GetProperty("QueryText").GetString().Should().HaveLength(200, "es el máximo del proveedor");
        body.GetProperty("Filter").GetProperty("IncludeCountries")[0].GetString().Should().Be("PE");
        body.EnumerateObject().Select(p => p.Name).Should().BeEquivalentTo("QueryText", "Filter", "MaxResults", "IntendedUse");
    }

    [Fact]
    public async Task La_posicion_llega_como_longitud_y_latitud_y_se_propone_al_reves()
    {
        var proposal = (await ProposeAsync(ReplyWith(ItemOf("PointAddress")))).Should().ContainSingle().Subject;

        proposal.Should().Be(new PointProposalDto(-12.0561234m, -77.1345679m, "Address", "Av. Argentina 100, Callao, Perú") { Confidence = 0.99m });
    }

    [Theory]
    [InlineData("InterpolatedAddress", "Address", true)]
    [InlineData("SecondaryAddress", "Address", false)]
    [InlineData("Street", "Locality", false)]
    [InlineData("Locality", "Locality", false)]
    public async Task Dice_con_cuanto_detalle_situa_y_si_lo_calculo(string type, string precision, bool estimated) =>
        (await ProposeAsync(ReplyWith(ItemOf(type)))).Single().Should().Match<PointProposalDto>(p => p.Precision == precision && p.IsEstimated == estimated);

    [Fact]
    public async Task Lo_que_no_sirve_se_descarta()
    {
        var reply = ReplyWith(
            ItemOf("Region"), ItemOf("PointAddress", country: "CL"), ItemOf("PointAddress", "[-77.1]"), ItemOf("PointAddress", "[-77.1, 95]"),
            """{"PlaceType":"PointAddress"}""", """{}""", ItemOf("Street"));

        (await ProposeAsync(reply)).Should().ContainSingle().Which.Precision.Should().Be("Locality");
        (await ProposeAsync("{}")).Should().BeEmpty();
    }

    [Fact]
    public async Task Un_fallo_del_proveedor_no_es_una_excepcion_y_no_deja_la_clave_ni_la_direccion_en_el_registro()
    {
        Func<HttpResponseMessage>[] failures =
        [
            () => new HttpResponseMessage(HttpStatusCode.Forbidden) { Content = new StringContent("Av. Argentina 100") },
            () => new HttpResponseMessage(HttpStatusCode.Found),
            () => Ok("<html>"),
            () => throw new HttpRequestException("sin red: " + Key),
            () => throw new TaskCanceledException("tiempo agotado"),
        ];
        foreach (var failure in failures)
        {
            var (geocoder, _, log) = Create(failure);

            (await geocoder.ProposeAsync(Request, Ct)).Error.Should().Be(GeocodingErrors.Unavailable);

            log.Lines.Should().ContainSingle().Which.Should().NotContain(Key).And.NotContain("Argentina");
        }
    }

    [Fact]
    public async Task Si_quien_pregunta_se_va_la_consulta_se_cancela()
    {
        var (geocoder, _, _) = Create(() => Ok(ReplyWith()));
        var ask = () => geocoder.ProposeAsync(Request, new CancellationToken(canceled: true));

        await ask.Should().ThrowAsync<OperationCanceledException>();
    }

    [Theory]
    [InlineData(null, Key)]
    [InlineData("sa-east-1", " ")]
    public async Task Sin_region_o_sin_clave_esta_apagado(string? region, string? key)
    {
        var geocoder = GeocoderOf(region, key);

        geocoder.SourceCode.Should().BeNull();
        (await geocoder.ProposeAsync(Request, Ct)).Error.Should().Be(GeocodingErrors.NotConfigured);
    }

    [Fact]
    public void Con_region_y_clave_es_Amazon_y_una_region_mal_escrita_impide_arrancar()
    {
        GeocoderOf("sa-east-1", Key).SourceCode.Should().Be("AMAZON_LOCATION");
        var start = () => GeocoderOf("ejemplo.com/", Key);
        start.Should().Throw<InvalidOperationException>().WithMessage("*Region*");
    }

    private static IGeocoder GeocoderOf(string? region, string? key)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Mdm"] = "Server=db;Database=Mdm",
            ["TenantProjection:SystemCode"] = "MDM",
            ["Geocoding:Amazon:Region"] = region,
            ["Geocoding:Amazon:ApiKey"] = key,
        }).Build();
        return new ServiceCollection().AddLogging().AddInfrastructure(configuration).BuildServiceProvider().GetRequiredService<IGeocoder>();
    }

    /// <summary>El proveedor: responde lo que se le dice y guarda lo que recibió.</summary>
    private sealed class Server(Func<HttpResponseMessage> respond) : HttpMessageHandler
    {
        public Uri? Url { get; private set; }

        public string? Body { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Url = request.RequestUri;
            Body = await request.Content!.ReadAsStringAsync(cancellationToken);
            return respond();
        }
    }

    private sealed class LogSpy : ILogger<AmazonGeocoder>
    {
        public List<string> Lines { get; } = [];

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Lines.Add(formatter(state, exception) + exception);
    }
}

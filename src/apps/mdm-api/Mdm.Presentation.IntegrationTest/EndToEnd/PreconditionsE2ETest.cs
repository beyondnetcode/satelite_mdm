using System.Net;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>ETag, If-Match, If-None-Match y concurrencia optimista contra SQL Server real (contrato §1.1).</summary>
[Collection(MdmApiCollection.Name)]
public sealed class PreconditionsE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private static readonly object Update = new { legalName = "Nombre nuevo" };

    [Fact]
    public async Task Alta_responde_201_con_location_y_etag_y_el_recurso_se_lee()
    {
        RequireApi();
        var code = NewCode();

        using var created = await SendAsync(new Call(HttpMethod.Post, PartiesUrl)
        {
            Body = PartyBody(code.ToLowerInvariant(), NewRuc()),
        });

        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var body = await JsonOf(created);
        var id = body.GetProperty("id").GetGuid();
        created.Headers.Location!.ToString().Should().EndWith($"{PartiesUrl}/{id}");
        VersionOf(created).Should().Be(body.GetProperty("version").GetInt64());

        using var read = await SendAsync(new Call(HttpMethod.Get, $"{PartiesUrl}/{id}"));
        read.StatusCode.Should().Be(HttpStatusCode.OK);
        VersionOf(read).Should().Be(VersionOf(created));
        var party = await JsonOf(read);
        party.GetProperty("code").GetString().Should().Be(code, "el código se normaliza a mayúsculas");
        party.GetProperty("status").GetString().Should().Be("Active");
        party.GetProperty("createdBy").GetString().Should().Be("usuario-de-prueba");
    }

    [Fact]
    public async Task Get_con_if_none_match_vigente_responde_304_y_con_otro_200()
    {
        RequireApi();
        var partner = await CreatePartnerAsync();

        using var notModified = await SendAsync(new Call(HttpMethod.Get, partner.Url) { IfNoneMatch = Quote(partner.Version) });
        using var changed = await SendAsync(new Call(HttpMethod.Get, partner.Url) { IfNoneMatch = Quote(partner.Version + 99) });

        notModified.StatusCode.Should().Be(HttpStatusCode.NotModified);
        (await notModified.Content.ReadAsStringAsync(Ct)).Should().BeEmpty();
        changed.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Put_correcto_responde_204_con_etag_nuevo_y_con_el_viejo_412()
    {
        RequireApi();
        var partner = await CreatePartnerAsync();
        var stale = partner.Version;

        using var ok = await WriteAsync(partner, new Step(HttpMethod.Put, string.Empty, Update));
        using var conflict = await SendAsync(new Call(HttpMethod.Put, partner.Url) { Body = Update, IfMatch = Quote(stale) });

        ok.StatusCode.Should().Be(HttpStatusCode.NoContent);
        partner.Version.Should().BeGreaterThan(stale);
        await ShouldBeProblemAsync(conflict, HttpStatusCode.PreconditionFailed, "precondition.failed");
    }

    [Fact]
    public async Task Put_sin_if_match_o_con_comodin_responde_428()
    {
        RequireApi();
        var partner = await CreatePartnerAsync();

        using var missing = await SendAsync(new Call(HttpMethod.Put, partner.Url) { Body = Update });
        using var wildcard = await SendAsync(new Call(HttpMethod.Put, partner.Url) { Body = Update, IfMatch = "*" });

        await ShouldBeProblemAsync(missing, HttpStatusCode.PreconditionRequired, "precondition.required");
        await ShouldBeProblemAsync(wildcard, HttpStatusCode.PreconditionRequired, "precondition.required");
    }

    [Theory]
    [InlineData("abc")]
    [InlineData("1")]
    [InlineData("W/\"1\"")]
    [InlineData("\"1\", \"2\"")]
    public async Task Put_con_if_match_mal_formado_responde_400(string ifMatch)
    {
        RequireApi();
        var partner = await CreatePartnerAsync();

        using var response = await SendAsync(new Call(HttpMethod.Put, partner.Url) { Body = Update, IfMatch = ifMatch });

        await ShouldBeProblemAsync(response, HttpStatusCode.BadRequest, "validation.failed");
    }

    [Fact]
    public async Task Dos_put_simultaneos_con_el_mismo_if_match_dejan_uno_2xx_y_otro_412()
    {
        RequireApi();
        for (var round = 0; round < 5; round++)
        {
            var partner = await CreatePartnerAsync(NewCode("R" + round));
            var ifMatch = Quote(partner.Version);

            var calls = new[] { "Primero", "Segundo" }.Select(name =>
                SendAsync(new Call(HttpMethod.Put, partner.Url)
                {
                    Body = new { legalName = name },
                    IfMatch = ifMatch,
                })).ToArray();
            var responses = await Task.WhenAll(calls);

            try
            {
                responses.Count(r => r.IsSuccessStatusCode).Should().Be(1, "round {0}", round);
                var loser = responses.Single(r => !r.IsSuccessStatusCode);
                await ShouldBeProblemAsync(loser, HttpStatusCode.PreconditionFailed, "precondition.failed");
            }
            finally
            {
                foreach (var response in responses)
                {
                    response.Dispose();
                }
            }
        }
    }

    [Fact]
    public async Task Cada_escritura_sube_la_version_y_la_sede_comparte_la_de_su_socio()
    {
        RequireApi();
        var partner = await CreatePartnerAsync();
        var v0 = partner.Version;

        var siteId = await AddSiteAsync(partner, "S1");
        var v1 = partner.Version;
        using var site = await SendAsync(new Call(HttpMethod.Get, $"{partner.SitesUrl}/{siteId}"));
        using var party = await SendAsync(new Call(HttpMethod.Get, partner.Url));
        using var list = await SendAsync(new Call(HttpMethod.Get, partner.SitesUrl));
        await ActAsync(partner, new Step(HttpMethod.Put, $"/establishments/{siteId}", SiteBody("S1", "Renombrada")));

        v1.Should().BeGreaterThan(v0, "abrir una sede cambia el socio");
        VersionOf(site).Should().Be(v1, "el ETag de la sede es la versión de su socio");
        VersionOf(party).Should().Be(v1);
        VersionOf(list).Should().Be(v1);
        (await AuditTrailOfAsync(partner)).Select(a => a.Action).Should().Equal("party.registered", "establishment.opened", "establishment.changed");
    }

    [Fact]
    public async Task Escribir_una_sede_con_el_etag_anterior_a_otra_sede_responde_412()
    {
        RequireApi();
        var partner = await CreatePartnerAsync();
        var first = await AddSiteAsync(partner, "S1");
        var second = await AddSiteAsync(partner, "S2");
        var staleForSecond = partner.Version;
        await ActAsync(partner, new Step(HttpMethod.Put, $"/establishments/{first}", SiteBody("S1", "Cambia la primera")));

        using var response = await SendAsync(new Call(HttpMethod.Put, $"{partner.SitesUrl}/{second}")
        {
            Body = SiteBody("S2", "Con ETag viejo"),
            IfMatch = Quote(staleForSecond),
        });

        await ShouldBeProblemAsync(response, HttpStatusCode.PreconditionFailed, "precondition.failed");
    }

    [Fact]
    public async Task Un_codigo_repetido_responde_409_aunque_cambie_la_capitalizacion_o_el_otro_este_archivado()
    {
        RequireApi();
        var partner = await CreatePartnerAsync();
        await ActAsync(partner, new Step(HttpMethod.Delete, string.Empty));

        using var repeated = await SendAsync(new Call(HttpMethod.Post, PartiesUrl) { Body = PartyBody(partner.Code.ToLowerInvariant(), NewRuc()) });

        await ShouldBeProblemAsync(repeated, HttpStatusCode.Conflict, "party.code_not_unique");
        repeated.Headers.Location.Should().BeNull();
    }
}

using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.Http;
using Mdm.Presentation.IntegrationTest.Support;
using Microsoft.AspNetCore.Http;

namespace Mdm.Presentation.IntegrationTest.Organization;

/// <summary>Los textos de un error van en el idioma que la persona eligió en la suite; el <c>code</c> no cambia (D-086).</summary>
public sealed class ProblemLanguageTest(SmokeApiFactory factory) : IClassFixture<SmokeApiFactory>
{
    [Theory]
    [InlineData(null, "es")]
    [InlineData("en", "en")]
    [InlineData("en-US,en;q=0.9,es;q=0.8", "en")]
    [InlineData("es;q=0.5, en;q=0.9", "en")]
    [InlineData("fr, es;q=0.5", "es")]
    [InlineData("en;q=0", "es")]
    [InlineData("de", "es")]
    [InlineData("???", "es")]
    public void El_idioma_sale_de_Accept_Language(string? header, string expected)
    {
        var http = new DefaultHttpContext();
        http.Request.Headers.AcceptLanguage = header;

        ProblemLanguage.Of(http.Request).Should().Be(expected);
    }

    [Fact]
    public void Ningun_codigo_de_error_se_queda_sin_ingles()
    {
        DomainErrorStatusMapper.Errors
            .Where(error => DomainErrorStatusMapper.TryMap(error, out var spec) && spec.Code != DomainErrorStatusMapper.ValidationFailed)
            .Append(DomainErrorStatusMapper.ValidationFailed)
            .Where(error => !EnglishProblemTexts.Contains(error)).Should().BeEmpty();
    }

    [Theory]
    [InlineData("es", "Falta la precondición If-Match")]
    [InlineData("en", "The If-Match precondition is missing")]
    public async Task Un_error_de_la_api_responde_en_el_idioma_pedido(string language, string title)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/v1/tenants/{FakeTenantReadStore.KnownTenantId}");
        request.Headers.Add(TestAuthHandler.SubjectHeader, "usuario-de-prueba");

        await CheckAsync(request, language, (HttpStatusCode.PreconditionRequired, "precondition.required", title));
    }

    [Theory]
    [InlineData("es", "No has iniciado sesión")]
    [InlineData("en", "You are not signed in")]
    public async Task Un_error_del_framework_responde_en_el_idioma_pedido(string language, string title)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/tenants");

        await CheckAsync(request, language, (HttpStatusCode.Unauthorized, "auth.unauthenticated", title));
    }

    private async Task CheckAsync(HttpRequestMessage request, string language, (HttpStatusCode Status, string Code, string Title) expected)
    {
        using var client = factory.CreateClient();
        request.Headers.AcceptLanguage.Add(new StringWithQualityHeaderValue(language));

        using var response = await client.SendAsync(request, TestContext.Current.CancellationToken);

        response.StatusCode.Should().Be(expected.Status);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        body.RootElement.GetProperty("code").GetString().Should().Be(expected.Code);
        body.RootElement.GetProperty("title").GetString().Should().Be(expected.Title);
        response.Content.Headers.ContentLanguage.Should().Equal(language);
        response.Headers.Vary.Should().Contain("Accept-Language");
    }
}

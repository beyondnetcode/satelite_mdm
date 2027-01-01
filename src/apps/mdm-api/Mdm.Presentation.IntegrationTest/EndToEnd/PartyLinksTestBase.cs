using System.Globalization;
using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Lo común de las pruebas de unidades de negocio y de relaciones entre socios. Las dos fechas son civiles, en Lima.</summary>
public abstract class PartyLinksTestBase(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    protected string InternalToken => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.InternalTenant.ToString() });

    protected string TokenOfB => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.TenantB.ToString(), Subject = "adversario-b" });

    /// <summary>Hoy en Lima, desplazado.</summary>
    protected static string Day(int offset = 0) =>
        DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-5)).AddDays(offset).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>Empresa del grupo cuyo rol empieza hace un mes.</summary>
    protected Task<Partner> CompanyAsync(string suffix) =>
        CreatePartnerAsync(Unique + suffix, new { roleTypeCode = "INTERNAL_COMPANY", validFrom = Day(-30) });

    protected async Task<JsonElement> ReadAsync(string url, string? token = null)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, url) { Token = token });
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return await JsonOf(response);
    }

    /// <summary>Alta que sale bien: su cuerpo.</summary>
    protected async Task<JsonElement> CreatedAsync(Call call)
    {
        using var response = await SendAsync(call);
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var body = await JsonOf(response);
        VersionOf(response).Should().Be(body.GetProperty("version").GetInt64());
        response.Headers.Location.Should().NotBeNull();
        return body;
    }

    protected async Task<long> WrittenAsync(Call call)
    {
        using var response = await SendAsync(call);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
        return VersionOf(response);
    }

    protected async Task<JsonElement> RejectedAsync(Call call, HttpStatusCode status, string code)
    {
        using var response = await SendAsync(call);
        await ShouldBeProblemAsync(response, status, code);
        return await JsonOf(response);
    }

    /// <summary>400 de un campo concreto.</summary>
    protected async Task InvalidAsync(Call call, string field, string error)
    {
        var problem = await RejectedAsync(call, HttpStatusCode.BadRequest, "validation.failed");
        problem.GetProperty("errors").GetProperty(field)[0].GetString().Should().Be(error);
        problem.TryGetProperty("field", out _).Should().BeFalse();
    }

    protected static IReadOnlyList<JsonElement> Items(JsonElement page) => [.. page.GetProperty("items").EnumerateArray()];

    protected static string? Text(JsonElement item, string name) => item.GetProperty(name).GetString();
}

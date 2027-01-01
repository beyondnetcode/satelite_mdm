using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Mantenimiento del catálogo de monedas (RS-05 a RS-08 de API-MDM-006, D-108) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class CurrencyE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Root = "/api/v1/catalogs/currencies";
    private const string PeruSettings = "/api/v1/catalogs/regional-settings/PE";

    private string InternalToken => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.InternalTenant.ToString() });

    private static object Data(string numericCode, string name = "Libra esterlina", int minorUnits = 2) => new { numericCode, name, minorUnits };

    private Call Post(object body) => new(HttpMethod.Post, Root) { Body = body, Token = InternalToken };

    private Call Put(string code, long version, object body) => new(HttpMethod.Put, $"{Root}/{code}") { Body = body, IfMatch = Quote(version), Token = InternalToken };

    private Call Act(string action, long version, object? body = null) =>
        new(HttpMethod.Post, $"{Root}/{action}") { Body = body, IfMatch = Quote(version), Token = InternalToken };

    private async Task CreateAsync(string code, string numericCode)
    {
        using var response = await SendAsync(Post(new { code, numericCode, name = "Libra esterlina", minorUnits = 2 }));
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        response.Headers.Location!.ToString().Should().EndWith($"{Root}/{code}");
        VersionOf(response).Should().Be(1);
        (await JsonOf(response)).GetProperty("code").GetString().Should().Be(code);
    }

    private async Task<long> WrittenAsync(Call call)
    {
        using var response = await SendAsync(call);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
        return VersionOf(response);
    }

    private async Task RejectedAsync(Call call, HttpStatusCode status, string code)
    {
        using var response = await SendAsync(call);
        await ShouldBeProblemAsync(response, status, code);
    }

    private async Task<JsonElement?> FindAsync(string code, string query = "")
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, Root + query));
        var items = (await JsonOf(response)).GetProperty("items").EnumerateArray().Where(c => c.GetProperty("code").GetString() == code).ToList();
        return items.Count == 0 ? null : items[0];
    }

    [Fact]
    public async Task Una_moneda_se_registra_se_cambia_se_desactiva_y_se_reactiva()
    {
        RequireApi();
        await CreateAsync("GBP", "826");
        (await FindAsync("GBP"))!.Value.GetProperty("isActive").GetBoolean().Should().BeTrue();

        (await WrittenAsync(Put("GBP", 1, Data("826", "Libra", 3)))).Should().Be(2);
        (await WrittenAsync(Act("GBP/deactivate", 2, new { reason = "ya no se usa" }))).Should().Be(3);
        (await FindAsync("GBP")).Should().BeNull();
        var inactive = (await FindAsync("GBP", "?includeInactive=true"))!.Value;
        inactive.GetProperty("name").GetString().Should().Be("Libra");
        inactive.GetProperty("minorUnits").GetInt32().Should().Be(3);
        inactive.GetProperty("version").GetInt64().Should().Be(3);
        (await WrittenAsync(Act("GBP/activate", 3))).Should().Be(4);

        using var scope = Fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        var id = (await context.Currencies.SingleAsync(c => c.Code == "GBP", Ct)).Id;
        var trail = await context.AuditEntries.IgnoreQueryFilters().Where(a => a.OrganizationId == id).OrderBy(a => a.OccurredAt).ToListAsync(Ct);
        trail.Select(a => a.Action).Should().Equal("currency.registered", "currency.changed", "currency.deactivated", "currency.activated");
        trail.Should().OnlyContain(a => a.TenantId == TestJwtIssuer.InternalTenant);
    }

    [Fact]
    public async Task Cada_error_llega_con_su_estado_y_en_su_orden()
    {
        RequireApi();
        await CreateAsync("CAD", "124");

        await RejectedAsync(Post(new { code = "CAD", numericCode = "123", name = "Otra", minorUnits = 2 }), HttpStatusCode.Conflict, "currency.code_not_unique");
        await RejectedAsync(Post(new { code = "CAX", numericCode = "124", name = "Otra", minorUnits = 0 }), HttpStatusCode.Conflict, "currency.numeric_code_not_unique");
        await RejectedAsync(Put("QQQ", 1, Data("001")), HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(Put("CAD", 9, Data("604")), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(Put("CAD", 1, Data("604")), HttpStatusCode.Conflict, "currency.numeric_code_not_unique");
        await RejectedAsync(Act("CAD/activate", 1), HttpStatusCode.Conflict, "currency.already_active");
        await RejectedAsync(new Call(HttpMethod.Put, Root + "/CAD") { Body = Data("124"), Token = InternalToken }, HttpStatusCode.PreconditionRequired, "precondition.required");
    }

    [Fact]
    public async Task El_alta_dice_que_campo_esta_mal()
    {
        RequireApi();
        var cases = new (object Body, string Field, string Code)[]
        {
            (new { code = "gbp", numericCode = "826", name = "Libra", minorUnits = 2 }, "code", "validation.currency_code_invalid"),
            (new { code = "GBX", numericCode = "82", name = "Libra", minorUnits = 2 }, "numericCode", "validation.currency_numeric_code_invalid"),
            (new { code = "GBX", numericCode = "001", name = "", minorUnits = 2 }, "name", "validation.name_required"),
            (new { code = "GBX", numericCode = "001", name = "Libra", minorUnits = 5 }, "minorUnits", "validation.currency_minor_units_invalid"),
        };

        foreach (var (body, field, code) in cases)
        {
            using var response = await SendAsync(Post(body));
            response.StatusCode.Should().Be(HttpStatusCode.BadRequest, field);
            (await JsonOf(response)).GetProperty("errors").GetProperty(field)[0].GetString().Should().Be(code);
        }
    }

    [Fact]
    public async Task La_de_un_pais_no_se_desactiva_y_la_desactivada_no_se_le_puede_dar()
    {
        RequireApi();
        var peru = new { currencyCodes = new[] { "PEN", "PAB" }, timeZones = new[] { "America/Lima" }, formatLocale = "es-PE", measurementSystem = "metric", weekStart = 1, clockCycle = "h23" };
        var version = (await FindAsync("PEN"))!.Value.GetProperty("version").GetInt64();
        using var settings = await SendAsync(new Call(HttpMethod.Get, PeruSettings));

        await RejectedAsync(Act("PEN/deactivate", version), HttpStatusCode.Conflict, "currency.in_use");
        await RejectedAsync(
            new Call(HttpMethod.Put, PeruSettings) { Body = peru, IfMatch = Quote(VersionOf(settings)), Token = InternalToken }, HttpStatusCode.BadRequest, "validation.failed");
    }

    [Fact]
    public async Task Un_tenant_cliente_las_lee_pero_no_las_cambia_aunque_tenga_el_scope()
    {
        RequireApi();

        (await FindAsync("USD")).Should().NotBeNull();
        await RejectedAsync(new Call(HttpMethod.Post, Root) { Body = new { code = "BZD", numericCode = "084", name = "Dólar beliceño", minorUnits = 2 } }, HttpStatusCode.Forbidden, "auth.forbidden");
        await RejectedAsync(new Call(HttpMethod.Post, Root + "/USD/deactivate") { IfMatch = Quote(1) }, HttpStatusCode.Forbidden, "auth.forbidden");
    }
}

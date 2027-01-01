using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Mantenimiento de las unidades de medida (SC-11 a SC-15 de API-MDM-004, D-109) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class UnitOfMeasureE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Root = "/api/v1/catalogs/units-of-measure";

    private string InternalToken => Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.InternalTenant.ToString() });

    private static object Ounce(string? code, string factor = "0.028349523125") => new
    {
        code,
        name = "Onza",
        unEce20Code = "ONZ",
        taxCodes = new[] { new { countryCode = "PE", code = "ONZ" } },
        dimension = "mass",
        measurementSystem = "imperial",
        conversion = new { referenceUnEce20Code = "KGM", factor },
    };

    private Call Post(object body) => new(HttpMethod.Post, Root) { Body = body, Token = InternalToken };

    private Call Put(string code, long version, object body) => new(HttpMethod.Put, $"{Root}/{code}") { Body = body, IfMatch = Quote(version), Token = InternalToken };

    private Call Act(string action, long version) => new(HttpMethod.Post, $"{Root}/{action}") { IfMatch = Quote(version), Token = InternalToken };

    private async Task CreateAsync(string code)
    {
        using var response = await SendAsync(Post(Ounce(code)));
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        response.Headers.Location!.ToString().Should().EndWith($"{Root}/{code}");
        VersionOf(response).Should().Be(1);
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

    private async Task<JsonElement> ReadAsync(string code)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, $"{Root}/{code}"));
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return await JsonOf(response);
    }

    [Fact]
    public async Task Una_unidad_nace_desactivada_se_corrige_su_equivalencia_y_se_activa()
    {
        RequireApi();
        await CreateAsync("OUNCE");
        var created = await ReadAsync("OUNCE");
        created.GetProperty("isActive").GetBoolean().Should().BeFalse();
        created.GetProperty("conversion").GetProperty("factor").GetString().Should().Be("0.028349523125");

        (await WrittenAsync(Put("OUNCE", 1, Ounce("ounce", "0.0311034768")))).Should().Be(2);
        (await WrittenAsync(Act("OUNCE/activate", 2))).Should().Be(3);
        var changed = await ReadAsync("OUNCE");
        changed.GetProperty("conversion").GetProperty("factor").GetString().Should().Be("0.0311034768");
        changed.GetProperty("isActive").GetBoolean().Should().BeTrue();

        (await WrittenAsync(Put("OUNCE", 3, new { name = "Onza" }))).Should().Be(4);
        (await ReadAsync("OUNCE")).GetProperty("conversion").ValueKind.Should().Be(JsonValueKind.Null);
        (await WrittenAsync(Act("OUNCE/deactivate", 4))).Should().Be(5);

        using var scope = Fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        var id = (await context.UnitsOfMeasure.SingleAsync(u => u.Code == "OUNCE", Ct)).Id;
        var trail = await context.AuditEntries.IgnoreQueryFilters().Where(a => a.OrganizationId == id).OrderBy(a => a.OccurredAt).Select(a => a.Action).ToListAsync(Ct);
        trail.Should().Equal("unit_of_measure.registered", "unit_of_measure.changed", "unit_of_measure.activated", "unit_of_measure.changed", "unit_of_measure.deactivated");
    }

    [Fact]
    public async Task Cada_error_llega_con_su_estado_y_en_su_orden()
    {
        RequireApi();
        await CreateAsync("STONE");

        await RejectedAsync(Post(Ounce("stone")), HttpStatusCode.Conflict, "unit_of_measure.code_not_unique");
        await RejectedAsync(Post(Ounce("1A")), HttpStatusCode.UnprocessableEntity, "unit_of_measure.code_invalid");
        await RejectedAsync(Put("NO_EXISTE", 1, Ounce(null)), HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(Put("STONE", 9, Ounce("OTHER")), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(Put("STONE", 1, Ounce("OTHER")), HttpStatusCode.UnprocessableEntity, "unit_of_measure.code_immutable");
        await RejectedAsync(
            Put("STONE", 1, new { name = "Piedra", dimension = "count", conversion = new { referenceUnEce20Code = "KGM", factor = "1" } }),
            HttpStatusCode.UnprocessableEntity,
            "unit_of_measure.not_convertible");
        await RejectedAsync(
            Put("STONE", 1, new { name = "Piedra", dimension = "mass", conversion = new { referenceUnEce20Code = "LBR", factor = "14" } }),
            HttpStatusCode.UnprocessableEntity,
            "unit_of_measure.reference_mismatch");
        await RejectedAsync(Act("STONE/deactivate", 1), HttpStatusCode.Conflict, "unit_of_measure.already_inactive");
        await RejectedAsync(new Call(HttpMethod.Post, Root + "/STONE/activate") { Token = InternalToken }, HttpStatusCode.PreconditionRequired, "precondition.required");
    }

    [Fact]
    public async Task El_alta_dice_que_campo_esta_mal()
    {
        RequireApi();
        var cases = new (object Body, string Field, string Code)[]
        {
            (new { code = "GRAIN" }, "name", "validation.name_required"),
            (new { code = "GRAIN", name = "Grano", unEce20Code = "G-R" }, "unEce20Code", "validation.un_ece_20_code_invalid"),
            (new { code = "GRAIN", name = "Grano", taxCodes = new[] { new { countryCode = "PE", code = "A-B" } } }, "taxCodes", "validation.tax_codes_invalid"),
            (new { code = "GRAIN", name = "Grano", dimension = "weight" }, "dimension", "validation.unit_dimension_invalid"),
            (Ounce("GRAIN", "0.1234567890123456"), "conversion.factor", "validation.unit_factor_invalid"),
        };

        foreach (var (body, field, code) in cases)
        {
            using var response = await SendAsync(Post(body));
            response.StatusCode.Should().Be(HttpStatusCode.BadRequest, field);
            (await JsonOf(response)).GetProperty("errors").GetProperty(field)[0].GetString().Should().Be(code);
        }
    }

    [Fact]
    public async Task Un_tenant_cliente_las_lee_pero_no_las_cambia_aunque_tenga_el_scope()
    {
        RequireApi();

        (await ReadAsync("POUND")).GetProperty("conversion").GetProperty("factor").GetString().Should().Be("0.45359237");
        await RejectedAsync(new Call(HttpMethod.Post, Root) { Body = Ounce("DRAM") }, HttpStatusCode.Forbidden, "auth.forbidden");
        await RejectedAsync(new Call(HttpMethod.Put, Root + "/POUND") { Body = Ounce("POUND"), IfMatch = Quote(1) }, HttpStatusCode.Forbidden, "auth.forbidden");
    }
}

using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Catálogo de sistemas externos (C-09 a C-13 y C-35 de API-MDM-002, D-106) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class ExternalSystemE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Root = "/api/v1/catalogs/external-systems";

    private string CodeOf(string suffix) => "X" + Unique.Replace('-', '_').ToUpperInvariant() + suffix;

    /// <summary>Lo que no se dice no viaja: el contrato no admite <c>code</c> en un cambio ni un origen nulo.</summary>
    private sealed record SystemBody([property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Code = null)
    {
        public string Name { get; init; } = "SAP";

        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? Origin { get; init; }

        public object[] Instances { get; init; } = [new { code = "prd 100", name = "Producción" }];

        public object[] ObjectTypes { get; init; } = [new { code = "company", name = "Empresa", appliesTo = new[] { "SERVICE", "PARTY" } }];
    }

    private async Task CreateAsync(string code)
    {
        using var response = await SendAsync(new Call(HttpMethod.Post, Root) { Body = new SystemBody(code) { Origin = "GROUP" } });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        response.Headers.Location!.ToString().Should().Be($"{Root}/{code}");
        var created = await JsonOf(response);
        created.GetProperty("code").GetString().Should().Be(code);
        created.GetProperty("id").GetGuid().Should().NotBeEmpty();
    }

    private async Task<long> WriteAsync(HttpMethod method, string url, (long Version, object? Body) write)
    {
        using var response = await SendAsync(new Call(method, url) { Body = write.Body, IfMatch = Quote(write.Version) });
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
        return VersionOf(response);
    }

    private async Task RejectedAsync(Call call, HttpStatusCode status, string code)
    {
        using var response = await SendAsync(call);
        await ShouldBeProblemAsync(response, status, code);
    }

    private async Task<JsonElement> GetAsync(string url)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, url));
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return await JsonOf(response);
    }

    private async Task<IEnumerable<string?>> CodesAsync(string query = "") =>
        (await GetAsync(Root + query)).GetProperty("items").EnumerateArray().Select(s => s.GetProperty("code").GetString());

    [Fact]
    public async Task Un_sistema_se_registra_se_lee_se_cambia_y_se_desactiva()
    {
        RequireApi();
        var code = CodeOf("A");
        await CreateAsync(code);

        var system = await GetAsync($"{Root}/{code}");
        system.GetProperty("origin").GetString().Should().Be("GROUP");
        system.GetProperty("acceptsReferences").GetBoolean().Should().BeTrue();
        system.GetProperty("instances")[0].GetProperty("code").GetString().Should().Be("PRD_100");
        system.GetProperty("objectTypes")[0].GetProperty("appliesTo").EnumerateArray().Select(a => a.GetString()).Should().Equal("PARTY", "SERVICE");

        (await WriteAsync(HttpMethod.Put, $"{Root}/{code}", (1, new SystemBody { Name = "SAP S/4" }))).Should().Be(2);
        (await WriteAsync(HttpMethod.Post, $"{Root}/{code}/deactivate", (2, new { reason = "migrado" }))).Should().Be(3);
        (await CodesAsync()).Should().NotContain(code);
        (await CodesAsync("?includeInactive=true")).Should().Contain(code);
        (await WriteAsync(HttpMethod.Post, $"{Root}/{code}/activate", (3, null))).Should().Be(4);
        (await GetAsync($"{Root}/{code}")).GetProperty("name").GetString().Should().Be("SAP S/4");
    }

    [Fact]
    public async Task Las_lecturas_responden_304_si_nada_cambio()
    {
        RequireApi();
        var code = CodeOf("E");
        await CreateAsync(code);

        foreach (var url in new[] { Root, $"{Root}/{code}" })
        {
            using var first = await SendAsync(new Call(HttpMethod.Get, url));
            using var second = await SendAsync(new Call(HttpMethod.Get, url) { IfNoneMatch = first.Headers.ETag!.ToString() });
            second.StatusCode.Should().Be(HttpStatusCode.NotModified);
        }
    }

    [Fact]
    public async Task Cada_error_llega_con_su_estado_y_en_su_orden()
    {
        RequireApi();
        var code = CodeOf("R");
        await CreateAsync(code);
        Call Put(object body, long version = 1) => new(HttpMethod.Put, $"{Root}/{code}") { Body = body, IfMatch = Quote(version) };
        var broken = new object[] { new { code = "-a", name = "x" } };

        await RejectedAsync(new Call(HttpMethod.Post, Root) { Body = new SystemBody(CodeOf("N")) { Name = "" } }, HttpStatusCode.BadRequest, "validation.failed");
        await RejectedAsync(new Call(HttpMethod.Post, Root) { Body = new SystemBody(CodeOf("N")) { Origin = "EXTERNAL" } }, HttpStatusCode.BadRequest, "validation.failed");
        await RejectedAsync(new Call(HttpMethod.Post, Root) { Body = new SystemBody("1") }, HttpStatusCode.UnprocessableEntity, "external_system.code_invalid");
        await RejectedAsync(new Call(HttpMethod.Post, Root) { Body = new SystemBody(CodeOf("N")) { Origin = "INTERNAL" } }, HttpStatusCode.UnprocessableEntity, "external_system.internal_code_unknown");
        await RejectedAsync(new Call(HttpMethod.Post, Root) { Body = new SystemBody(code) }, HttpStatusCode.Conflict, "external_system.code_duplicate");
        await RejectedAsync(new Call(HttpMethod.Get, $"{Root}/{code.ToLowerInvariant()}"), HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Get, $"{Root}?includeInactive=quizas"), HttpStatusCode.BadRequest, "validation.failed");
        await RejectedAsync(Put(new SystemBody { ObjectTypes = broken }, version: 9), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await RejectedAsync(Put(new SystemBody { ObjectTypes = broken }), HttpStatusCode.UnprocessableEntity, "external_system.object_type_code_invalid");
        await RejectedAsync(Put(new SystemBody { ObjectTypes = [new { code = "asset", name = "Activo" }] }), HttpStatusCode.UnprocessableEntity, "external_system.entry_removed");
        await RejectedAsync(Put(new SystemBody { Origin = "INTERNAL" }), HttpStatusCode.BadRequest, "validation.failed");
        await RejectedAsync(new Call(HttpMethod.Put, $"{Root}/{code}") { Body = new SystemBody() }, HttpStatusCode.PreconditionRequired, "precondition.required");
        await RejectedAsync(new Call(HttpMethod.Post, $"{Root}/{code}/activate") { IfMatch = Quote(1) }, HttpStatusCode.Conflict, "external_system.already_active");
    }

    [Fact]
    public async Task El_sistema_de_otro_tenant_no_existe_y_su_codigo_esta_libre()
    {
        RequireApi();
        var code = CodeOf("T");
        await CreateAsync(code);
        var adversary = Fixture.Issue(new TokenSpec { TenantClaim = TestJwtIssuer.TenantB.ToString(), Subject = "adversario-b" });

        await RejectedAsync(new Call(HttpMethod.Get, $"{Root}/{code}") { Token = adversary }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Post, $"{Root}/{code}/deactivate") { Token = adversary, IfMatch = Quote(1) }, HttpStatusCode.NotFound, "common.not_found");
        using var created = await SendAsync(new Call(HttpMethod.Post, Root) { Token = adversary, Body = new SystemBody(code) });
        created.StatusCode.Should().Be(HttpStatusCode.Created);
    }
}

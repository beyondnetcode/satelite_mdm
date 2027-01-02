using System.Text.Json.Nodes;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.EndToEnd;
using Mdm.Presentation.IntegrationTest.Support;
using Xunit.Sdk;

namespace Mdm.Presentation.IntegrationTest.Conformance;

/// <summary>
/// Conformidad simulador/API (G-715): los mismos casos que <c>conformance.test.ts</c> ejecuta contra el simulador, aquí contra la API
/// completa por HTTP. La API es la verdad: si un caso difiere se registra en GAPS.md y se marca <c>pending</c>, no se ajusta para que pase.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class SimulatorConformanceTest(MdmApiFixture fixture) : PartyLinksTestBase(fixture)
{
    public static TheoryData<string> Agreed => Ids(pending: false);

    public static TheoryData<string> Pending => Ids(pending: true);

    [Fact]
    public void El_archivo_de_casos_es_de_la_version_que_este_ejecutor_entiende()
    {
        var (version, cases) = ConformanceFile.Content.Value;
        version.Should().Be(1);
        cases.Select(c => c.Id).Should().NotBeEmpty().And.OnlyHaveUniqueItems();
    }

    [Theory]
    [MemberData(nameof(Agreed))]
    public async Task La_API_cumple_el_caso_compartido(string id)
    {
        RequireApi();
        await RunAsync(CaseOf(id));
    }

    /// <summary>Un caso pendiente sigue fallando por su motivo: si ya se cumple, sobra la marca y hay que cerrar su gap.</summary>
    [Theory]
    [MemberData(nameof(Pending))]
    public async Task La_API_aun_difiere_en_el_caso_pendiente(string id)
    {
        RequireApi();
        var item = CaseOf(id);
        var run = () => RunAsync(item);
        var failure = await run.Should().ThrowAsync<XunitException>($"{id} ya se cumple: quita su «pending» y cierra {item.Pending!.Gap}");
        failure.Which.Message.Should().Contain(item.Pending.ApiCode, item.Pending.Reason);
    }

    private static TheoryData<string> Ids(bool pending) => new(ConformanceFile.Content.Value.Cases.Where(c => c.IsPendingHere == pending).Select(c => c.Id));

    private static ConformanceCase CaseOf(string id) => ConformanceFile.Content.Value.Cases.Single(c => c.Id == id);

    private async Task RunAsync(ConformanceCase item)
    {
        var values = new ConformanceValues("K" + Unique[..6]);
        foreach (var step in item.Steps)
        {
            await RunStepAsync(step, values);
        }
    }

    private async Task RunStepAsync(ConformanceStep step, ConformanceValues values)
    {
        // El tenant interno puede con todo lo que usan los casos, también con los datos de la plataforma (D-069).
        var call = ConformanceRoutes.For(step.Op, [.. step.Args.Select(values.Resolve)]) with { Token = InternalToken };
        using var response = await SendAsync(call);
        var text = await response.Content.ReadAsStringAsync(Ct);
        response.IsSuccessStatusCode.Should().Be(step.Expect.Ok, "{0} respondió {1} {2}", step.Op, (int)response.StatusCode, text);
        if (!step.Expect.Ok)
        {
            ShouldBeExpectedProblem((int)response.StatusCode, JsonNode.Parse(text)!, step.Expect);
            return;
        }

        var body = text.Length == 0 ? new JsonObject { ["version"] = VersionOf(response) } : JsonNode.Parse(text);
        if (step.Save is not null)
        {
            values.Save(step.Save, body);
        }

        foreach (var check in step.Check)
        {
            ShouldPass(ConformanceValues.Pick(body, check.Path), check, values);
        }
    }

    private static void ShouldBeExpectedProblem(int status, JsonNode problem, ConformanceExpectation expected)
    {
        (status, problem["code"]?.ToString()).Should().Be((expected.Status!.Value, expected.Code), "{0}", problem.ToJsonString());
        if (expected.Field is not null)
        {
            var fields = problem["errors"]?.AsObject().Select(e => e.Key) ?? [];
            fields.Should().Equal([expected.Field], "{0}", problem.ToJsonString());
        }
    }

    private static void ShouldPass(JsonNode? actual, ConformanceCheck check, ConformanceValues values)
    {
        var items = (actual as JsonArray)?.Select(i => i?.ToJsonString()).ToList() ?? [];
        if (check.EqualTo is not null)
        {
            (actual?.ToJsonString()).Should().Be(values.Resolve(check.EqualTo)!.ToJsonString(), "es «{0}»", check.Path);
        }

        if (check.Includes is not null)
        {
            items.Should().Contain(values.Resolve(check.Includes)!.ToJsonString(), "es «{0}»", check.Path);
        }

        if (check.Length is { } length)
        {
            items.Should().HaveCount(length, "es «{0}»", check.Path);
        }
    }
}

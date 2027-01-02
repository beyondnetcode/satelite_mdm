using System.Diagnostics;
using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>SU-01 a SU-08, PL-05, PL-07, PL-08 y PZ-01 a PZ-05 por HTTP real y contra SQL Server, con distritos que ninguna otra prueba usa.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class GeographyChangesE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string Successions = "/api/v1/geo/successions";
    private const string Zones = "/api/v1/geo/postal-zones";
    private const string Places = "/api/v1/geo/places";

    private string Internal(string subject) => Fixture.Issue(new TokenSpec { Subject = subject, TenantClaim = TestJwtIssuer.InternalTenant.ToString() });

    private async Task<JsonElement> GetAsync(string url, string? token = null)
    {
        using var response = await SendAsync(new Call(HttpMethod.Get, url) { Token = token });
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return await JsonOf(response);
    }

    private async Task<Guid> PlaceAsync(string code) => (await GetAsync($"{Places}/resolve?value={code}&scheme=UBIGEO-INEI")).GetProperty("place").GetProperty("id").GetGuid();

#pragma warning disable S107 // Una petición con su versión, su cuerpo y quién la hace.
    private Task<HttpResponseMessage> WriteAsync(string url, long version, object? body, string subject = "bruno") =>
#pragma warning restore S107
        SendAsync(new Call(HttpMethod.Post, url) { Token = Internal(subject), IfMatch = Quote(version), Body = body });

    private async Task<Guid> LocationAsync(Guid place)
    {
        using var response = await SendAsync(new Call(HttpMethod.Post, "/api/v1/locations")
        {
            Body = new { code = NewCode("L"), name = "Almacén", locationTypeCode = "WAREHOUSE", countryCode = "PE", geoPlaceId = place, address = new { line1 = "Av. 1" } },
        });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await JsonOf(response)).GetProperty("id").GetGuid();
    }

    [Fact]
    public async Task Una_fusion_se_propone_la_aprueba_otra_persona_y_cada_tenant_decide_sobre_sus_direcciones()
    {
        RequireApi();
        var (ending, absorbing) = (await PlaceAsync("250302"), await PlaceAsync("250303"));
        var location = await LocationAsync(ending);
        var before = await GetAsync($"/api/v1/locations/{location}");
        using var proposed = await SendAsync(new Call(HttpMethod.Post, Successions)
        {
            Token = Internal("ana"),
            Body = new
            {
                type = "Merge", legalAct = "Ley 32000", effectiveOn = "2026-01-01",
                participants = new[] { new { placeId = ending, role = "Predecessor", continues = false }, new { placeId = absorbing, role = "Predecessor", continues = true } },
            },
        });
        proposed.StatusCode.Should().Be(HttpStatusCode.Created, await proposed.Content.ReadAsStringAsync(Ct));
        var url = proposed.Headers.Location!.ToString();

        using var own = await WriteAsync(url + "/approve", 1, null, "ana");
        await ShouldBeProblemAsync(own, HttpStatusCode.Conflict, "geo.succession.same_actor");
        using var early = await SendAsync(new Call(HttpMethod.Post, $"{url}/affected-addresses/{location}/resolve") { IfMatch = Quote(1), Body = new { decision = "Keep" } });
        await ShouldBeProblemAsync(early, HttpStatusCode.Conflict, "geo.succession.not_approved");
        using var approved = await WriteAsync(url + "/approve", 1, new { reason = "Publicada" });
        var approval = await JsonOf(approved);
        approved.StatusCode.Should().Be(HttpStatusCode.OK, approval.ToString());
        approval.GetProperty("affectedAddresses").GetProperty("totalCount").GetInt32().Should().Be(0, "el tenant interno no tiene ninguna ahí");
        approval.GetProperty("affectedAddresses").GetProperty("otherTenantsCount").GetInt32().Should().Be(1);

        var item = (await GetAsync(url + "/affected-addresses?reviewStatus=Pending")).GetProperty("items").EnumerateArray().Should().ContainSingle().Subject;
        item.GetProperty("locationId").GetGuid().Should().Be(location);
        item.GetProperty("candidatePlaceIds")[0].GetGuid().Should().Be(absorbing);
        using var wrong = await SendAsync(new Call(HttpMethod.Post, $"{url}/affected-addresses/{location}/resolve") { IfMatch = Quote(1), Body = new { decision = "Reassign", targetPlaceId = ending } });
        await ShouldBeProblemAsync(wrong, HttpStatusCode.UnprocessableEntity, "geo.address_review.target_invalid");
        using var decided = await SendAsync(new Call(HttpMethod.Post, $"{url}/affected-addresses/{location}/resolve") { IfMatch = Quote(1), Body = new { decision = "Reassign", targetPlaceId = absorbing } });
        decided.StatusCode.Should().Be(HttpStatusCode.NoContent, await decided.Content.ReadAsStringAsync(Ct));
        VersionOf(decided).Should().Be(2);

        var succession = await WaitForAppliedAsync(url);
        succession.GetProperty("appliedParticipantCount").GetInt32().Should().Be(2);
        (await GetAsync($"/api/v1/locations/{location}")).ToString().Should().Be(before.ToString(), "nadie cambia la dirección por su dueño");
        var place = await GetAsync($"{Places}/{ending}?view=full");
        place.GetProperty("status").GetString().Should().Be("Historical");
        place.GetProperty("successions").GetArrayLength().Should().Be(1);
        (await GetAsync($"{Places}/resolve?value=250302&scheme=UBIGEO-INEI")).GetProperty("resolution").GetProperty("successors")[0].GetProperty("id").GetGuid().Should().Be(absorbing);
        (await GetAsync($"{Successions}?placeId={ending}")).GetProperty("items").GetArrayLength().Should().Be(1);
    }

    private async Task<JsonElement> WaitForAppliedAsync(string url)
    {
        for (var waited = Stopwatch.StartNew(); waited.Elapsed < BackgroundPatience;)
        {
            var succession = await GetAsync(url);
            if (succession.GetProperty("status").GetString() == "Applied")
            {
                return succession;
            }

            await Task.Delay(200, Ct);
        }

        throw new TimeoutException("La sucesión no se aplicó.");
    }

    /// <summary>Un cambio de nombre que empieza en 2090: mientras tanto, el proceso en segundo plano no lo toca.</summary>
    private async Task<string> ProposeRenameAsync(string code)
    {
        var place = await PlaceAsync(code);
        using var proposed = await SendAsync(new Call(HttpMethod.Post, Successions)
        {
            Token = Internal("ana"),
            Body = new
            {
                type = "Rename", legalAct = "Ley 32001", effectiveOn = "2090-01-01",
                participants = new[] { new { placeId = place, role = "Subject", newOfficialName = "Nombre de " + code } },
            },
        });
        proposed.StatusCode.Should().Be(HttpStatusCode.Created, await proposed.Content.ReadAsStringAsync(Ct));
        return proposed.Headers.Location!.ToString();
    }

    [Fact]
    public async Task Una_sucesion_rechazada_no_cambia_el_lugar()
    {
        RequireApi();
        var url = await ProposeRenameAsync("250105");

        using var rejected = await WriteAsync(url + "/reject", 1, new { reason = "La ley no se publicó" });

        rejected.StatusCode.Should().Be(HttpStatusCode.NoContent, await rejected.Content.ReadAsStringAsync(Ct));
        (await GetAsync(url)).GetProperty("status").GetString().Should().Be("Rejected");
        (await GetAsync($"{Places}/{await PlaceAsync("250105")}")).GetProperty("officialName").GetString().Should().NotBe("Nombre de 250105");
    }

    [Fact]
    public async Task Un_participante_solo_se_reintenta_si_fallo()
    {
        RequireApi();
        var url = await ProposeRenameAsync("250106");
        using var approved = await WriteAsync(url + "/approve", 1, null);
        approved.StatusCode.Should().Be(HttpStatusCode.OK, await approved.Content.ReadAsStringAsync(Ct));
        var participant = (await GetAsync(url)).GetProperty("participants")[0].GetProperty("id").GetGuid();
        var retry = $"{url}/participants/{participant}/retry";

        using var early = await WriteAsync(retry, 2, null);
        early.StatusCode.Should().Be(HttpStatusCode.Conflict, await early.Content.ReadAsStringAsync(Ct));

        // El fallo lo escribe el proceso en segundo plano; aquí se pone a mano porque por HTTP no se puede provocar.
        using (var scope = Fixture.Factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<MdmDbContext>().SuccessionParticipants.Where(p => p.Id == participant)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.FailedAt, DateTimeOffset.UtcNow).SetProperty(p => p.FailureReason, "prueba"), Ct);
        }

        using var retried = await WriteAsync(retry, 2, null);
        retried.StatusCode.Should().Be(HttpStatusCode.NoContent, await retried.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Las_listas_exigen_filtro_y_un_rango_corto()
    {
        RequireApi();
        using var none = await SendAsync(new Call(HttpMethod.Get, Successions));
        await ShouldBeProblemAsync(none, HttpStatusCode.UnprocessableEntity, "validation.filter_required");
        using var wide = await SendAsync(new Call(HttpMethod.Get, Successions + "?effectiveFrom=2026-01-01&effectiveTo=2026-12-31"));
        await ShouldBeProblemAsync(wide, HttpStatusCode.UnprocessableEntity, "validation.range_exceeded");
        (await JsonOf(wide)).GetProperty("maxDays").GetInt32().Should().Be(31);
        using var unreadable = await SendAsync(new Call(HttpMethod.Get, Successions + "?placeId=x"));
        await ShouldBeProblemAsync(unreadable, HttpStatusCode.BadRequest, "validation.failed");
        using var zones = await SendAsync(new Call(HttpMethod.Get, Zones));
        (await JsonOf(zones)).GetProperty("minLength").GetInt32().Should().Be(3);
        using var flag = await SendAsync(new Call(HttpMethod.Get, Zones + "?countryCode=PE&currentOnly=quizas"));
        await ShouldBeProblemAsync(flag, HttpStatusCode.BadRequest, "validation.failed");
        using var missing = await SendAsync(new Call(HttpMethod.Get, $"{Zones}/{Guid.NewGuid()}"));
        await ShouldBeProblemAsync(missing, HttpStatusCode.NotFound, "common.not_found");
        using var limit = await SendAsync(new Call(HttpMethod.Get, $"{Successions}/{Guid.NewGuid()}/affected-addresses?limit=x"));
        await ShouldBeProblemAsync(limit, HttpStatusCode.BadRequest, "validation.failed");
    }

    [Fact]
    public async Task El_nombre_oficial_se_corrige_y_otro_se_anade_y_se_vence()
    {
        RequireApi();
        var place = $"{Places}/{await PlaceAsync("250304")}";
        var body = new { languageCode = "es", officialName = "Nombre corregido", reason = "Error de la fuente" };
        using var blind = await SendAsync(new Call(HttpMethod.Put, place + "/official-name") { Token = Internal("ana"), Body = body });
        await ShouldBeProblemAsync(blind, HttpStatusCode.PreconditionRequired, "precondition.required");
        using var corrected = await SendAsync(new Call(HttpMethod.Put, place + "/official-name") { Token = Internal("ana"), Body = body, IfMatch = Quote(1) });
        corrected.StatusCode.Should().Be(HttpStatusCode.NoContent, await corrected.Content.ReadAsStringAsync(Ct));

        using var added = await WriteAsync(place + "/names", 2, new { name = "Otro nombre", languageCode = "es", kind = "Alternative", sourceCode = "ORG" });
        added.StatusCode.Should().Be(HttpStatusCode.Created, await added.Content.ReadAsStringAsync(Ct));
        VersionOf(added).Should().Be(3);
        using var again = await WriteAsync(place + "/names", 3, new { name = "OTRO NOMBRE", languageCode = "es", kind = "Alternative", sourceCode = "ORG" });
        await ShouldBeProblemAsync(again, HttpStatusCode.Conflict, "geo.name.duplicate");
        using var expired = await WriteAsync(added.Headers.Location + "/expire", 3, new { reason = "Ya no se usa" });
        expired.StatusCode.Should().Be(HttpStatusCode.NoContent, await expired.Content.ReadAsStringAsync(Ct));
        (await GetAsync(place)).GetProperty("officialName").GetString().Should().Be("Nombre corregido");
        (await GetAsync(place + "/names")).GetProperty("items").GetArrayLength().Should().Be(3);
    }

    [Fact]
    public async Task Una_zona_postal_se_registra_cambia_de_lugares_y_se_vence()
    {
        RequireApi();
        var (a, b) = (await PlaceAsync("250101"), await PlaceAsync("250102"));
        Call Register() => new(HttpMethod.Post, Zones) { Token = Internal("ana"), Body = new { countryCode = "PE", code = "25001", placeIds = new[] { a }, sourceCode = "ORG", validFrom = "2026-01-01" } };
        using var created = await SendAsync(Register());
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync(Ct));
        using var twice = await SendAsync(Register());
        await ShouldBeProblemAsync(twice, HttpStatusCode.Conflict, "geo.postal_zone.code_duplicate");

        var url = created.Headers.Location!.ToString();
        using var replaced = await SendAsync(new Call(HttpMethod.Put, url + "/places") { Token = Internal("ana"), IfMatch = Quote(1), Body = new { placeIds = new[] { a, b } } });
        replaced.StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await GetAsync(url)).GetProperty("places").GetArrayLength().Should().Be(2);
        (await GetAsync($"{Zones}?placeId={b}&currentOnly=true")).GetProperty("items").GetArrayLength().Should().Be(1);
        using var expired = await WriteAsync(url + "/expire", 2, new { validTo = "2026-06-30", reason = "Retirada" });
        expired.StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await GetAsync(url)).GetProperty("isCurrent").GetBoolean().Should().BeFalse();
    }
}

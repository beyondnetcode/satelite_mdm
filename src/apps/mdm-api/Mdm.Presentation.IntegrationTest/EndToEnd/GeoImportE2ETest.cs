using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using Mdm.Domain.Geography.Imports;
using Mdm.Infrastructure.Persistence;
using Mdm.Presentation.IntegrationTest.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>IM-01 a IM-07 y TL-01, TL-03 y TL-07 de extremo a extremo: el archivo se sube, otra persona lo revisa y los puertos se consultan.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class GeoImportE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    private const string ImportsUrl = "/api/v1/geo/imports";
    private const string TradeUrl = "/api/v1/geo/trade-locations";
    private const string InternalUrl = "/api/v1/internal/trade-locations/";

    private static readonly object Metadata = new { sourceCode = "UNECE", sourceVersion = "2026-1", dataCutoffDate = "2026-06-01", format = "UNLOCODE_CSV" };

    private string TokenOf(string subject) => Fixture.Issue(new TokenSpec { Subject = subject, TenantClaim = TestJwtIssuer.InternalTenant.ToString() });

    private Call Get(string url) => new(HttpMethod.Get, url) { Token = TokenOf("ana") };

    private async Task<HttpResponseMessage> UploadAsync(byte[] content, object? metadata, string fileName = "unlocode.csv")
    {
        using var form = new MultipartFormDataContent { { new ByteArrayContent(content), "file", fileName } };
        if (metadata is not null)
        {
            form.Add(JsonContent.Create(metadata), "metadata");
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(ImportsUrl, UriKind.Relative)) { Content = form };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", TokenOf("ana"));
        return await Client.SendAsync(request, Ct);
    }

    private async Task<(JsonElement Body, long Version)> WaitForAsync(string url, params string[] statuses)
    {
        for (var waited = Stopwatch.StartNew(); waited.Elapsed < BackgroundPatience;)
        {
            using var response = await SendAsync(Get(url));
            var body = await JsonOf(response);
            if (statuses.Contains(body.GetProperty("status").GetString()))
            {
                return (body, VersionOf(response));
            }

            await Task.Delay(200, Ct);
        }

        throw new TimeoutException($"{url} no llegó a {string.Join(" ni a ", statuses)}.");
    }

#pragma warning disable S107 // Una petición con su versión, su cuerpo y quién la hace.
    private Task<HttpResponseMessage> ReviewAsync(string url, long version, object? body = null, string subject = "bruno") =>
#pragma warning restore S107
        SendAsync(new Call(HttpMethod.Post, url) { Token = TokenOf(subject), IfMatch = Quote(version), Body = body });

    private async Task<string> ImportAsync(string csv)
    {
        using var uploaded = await UploadAsync(Encoding.UTF8.GetBytes(csv), Metadata);
        uploaded.StatusCode.Should().Be(HttpStatusCode.Accepted, await uploaded.Content.ReadAsStringAsync(Ct));
        return uploaded.Headers.Location!.ToString();
    }

    [Fact]
    public async Task Un_archivo_se_sube_se_revisa_por_otra_persona_y_sus_puertos_quedan_publicados()
    {
        RequireApi();
        var url = await ImportAsync(",EC,GYE,Guayaquil,Guayaquil,G,AI,1--4----,0401,,0210S 07950W,\n,EC,TUL,Tulcan,Tulcan,C,AI,-------B,0401,,,\n");
        var (batch, version) = await WaitForAsync(url, "ReadyForReview");
        batch.GetProperty("counts").GetProperty("added").GetInt32().Should().Be(2);

        using var unchanged = await SendAsync(Get(url) with { IfNoneMatch = Quote(version) });
        unchanged.StatusCode.Should().Be(HttpStatusCode.NotModified);
        using var own = await ReviewAsync(url + "/approve", version, subject: "ana");
        await ShouldBeProblemAsync(own, HttpStatusCode.Conflict, "geo.import.same_actor");
        using var old = await ReviewAsync(url + "/approve", version - 1);
        old.StatusCode.Should().Be(HttpStatusCode.PreconditionFailed);
        using var approved = await ReviewAsync(url + "/approve", version, new { reason = "Revisado" });
        approved.StatusCode.Should().Be(HttpStatusCode.Accepted);
        (await WaitForAsync(url, "Applied")).Body.GetProperty("decidedBy").GetString().Should().Be("bruno");

        using var list = await SendAsync(Get(TradeUrl + "?countryCode=EC&function=SEAPORT&usableInTradeDocuments=true"));
        var port = (await JsonOf(list)).GetProperty("items").EnumerateArray().Should().ContainSingle().Subject;
        port.GetProperty("tradeLocation").GetProperty("unLocode").GetString().Should().Be("ECGYE");
        using var detail = await SendAsync(Get($"{TradeUrl}/{port.GetProperty("id").GetGuid()}"));
        (await JsonOf(detail)).GetProperty("tradeLocation").GetProperty("functions").GetArrayLength().Should().Be(2);
        using var byCode = await SendAsync(Get(InternalUrl + "ecgye"));
        byCode.Headers.CacheControl!.ToString().Should().Contain("must-revalidate").And.Contain("private");
        using var again = await SendAsync(Get(InternalUrl + "ECGYE") with { IfNoneMatch = Quote(VersionOf(byCode)) });
        again.StatusCode.Should().Be(HttpStatusCode.NotModified);
        using var full = await SendAsync(Get($"/api/v1/geo/places/{port.GetProperty("id").GetGuid()}?view=full"));
        (await JsonOf(full)).GetProperty("geoReference").GetProperty("precision").GetString().Should().Be("Locality");
        using var border = await SendAsync(Get(InternalUrl + "ECTUL"));
        (await JsonOf(border)).GetProperty("tradeLocation").GetProperty("usableInTradeDocuments").GetBoolean().Should().BeFalse();
    }

    [Fact]
    public async Task Un_puerto_que_UNECE_publica_sin_estado_se_carga_y_para_corregirlo_hay_que_darle_uno()
    {
        RequireApi();
        var url = await ImportAsync(",CO,BUN,Buenaventura,Buenaventura,VAC,,1-------,0401,,,\n,CO,TLU,Tolu,Tolu,SUC,RR,1-------,0401,,,\n");
        var (_, version) = await WaitForAsync(url, "ReadyForReview");
        using var diffs = await SendAsync(Get(url + "/diffs"));
        (await JsonOf(diffs)).GetProperty("items").EnumerateArray().Select(d => d.GetProperty("after").GetProperty("uneceStatus").GetString()).Should().Equal(null, "RR");
        (await ReviewAsync(url + "/approve", version)).Dispose();
        await WaitForAsync(url, "Applied");

        using var listed = await SendAsync(Get(TradeUrl + "?countryCode=CO&uneceStatus=RR"));
        (await JsonOf(listed)).GetProperty("items").EnumerateArray().Should().ContainSingle().Which.GetProperty("tradeLocation").GetProperty("unLocode").GetString().Should().Be("COTLU");
        using var port = await SendAsync(Get(InternalUrl + "COBUN"));
        var place = await JsonOf(port);
        place.GetProperty("tradeLocation").GetProperty("uneceStatus").ValueKind.Should().Be(JsonValueKind.Null);
        place.GetProperty("tradeLocation").GetProperty("usableInTradeDocuments").GetBoolean().Should().BeFalse();

        var attributes = $"{TradeUrl}/{place.GetProperty("id").GetGuid()}/trade-attributes";
        using var noStatus = await SendAsync(new Call(HttpMethod.Put, attributes) { Token = TokenOf("ana"), IfMatch = Quote(VersionOf(port)), Body = new { functions = new[] { "SEAPORT" }, reason = "Corrección" } });
        await ShouldBeProblemAsync(noStatus, HttpStatusCode.BadRequest, "validation.failed");
        using var changed = await SendAsync(new Call(HttpMethod.Put, attributes) { Token = TokenOf("ana"), IfMatch = Quote(VersionOf(port)), Body = new { functions = new[] { "SEAPORT" }, uneceStatus = "QQ", reason = "Corrección" } });
        changed.StatusCode.Should().Be(HttpStatusCode.NoContent, await changed.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Una_diferencia_que_pide_decision_bloquea_la_aprobacion_hasta_decidirla()
    {
        RequireApi();
        var first = await ImportAsync(",BR,SSZ,Santos,Santos,SP,AI,1-------,0401,,,\n");
        var ready = await WaitForAsync(first, "ReadyForReview");
        (await ReviewAsync(first + "/approve", ready.Version)).Dispose();
        await WaitForAsync(first, "Applied");
        var url = await ImportAsync(",BR,SSZ,Puerto de Santos,Puerto de Santos,SP,AI,1-------,0401,,,\n");
        var (batch, version) = await WaitForAsync(url, "ReadyForReview");
        batch.GetProperty("counts").GetProperty("pendingDecisions").GetInt32().Should().Be(1);

        using var early = await ReviewAsync(url + "/approve", version);
        await ShouldBeProblemAsync(early, HttpStatusCode.Conflict, "geo.import.not_reviewed");
        using var listed = await SendAsync(Get(url + "/diffs?kind=Changed&requiresDecision=true"));
        var diff = (await JsonOf(listed)).GetProperty("items").EnumerateArray().Single();
        diff.GetProperty("before").GetProperty("officialName").GetString().Should().Be("Santos");
        using var unknown = await ReviewAsync(url + "/diff-decisions", version, new { decisions = new[] { new { diffId = Guid.NewGuid(), decision = "Accept" } } });
        await ShouldBeProblemAsync(unknown, HttpStatusCode.UnprocessableEntity, "geo.import.diff_not_found");
        using var decided = await ReviewAsync(url + "/diff-decisions", version, new { decisions = new[] { new { diffId = diff.GetProperty("id").GetGuid(), decision = "Exclude" } } });
        decided.StatusCode.Should().Be(HttpStatusCode.NoContent);
        using var noReason = await ReviewAsync(url + "/reject", VersionOf(decided));
        await ShouldBeProblemAsync(noReason, HttpStatusCode.BadRequest, "validation.failed");
        using var approved = await ReviewAsync(url + "/approve", VersionOf(decided));
        approved.StatusCode.Should().Be(HttpStatusCode.Accepted);

        await WaitForAsync(url, "Applied");
        using var port = await SendAsync(Get(InternalUrl + "BRSSZ"));
        (await JsonOf(port)).GetProperty("officialName").GetString().Should().Be("Santos", "la diferencia se excluyó");
    }

    [Fact]
    public async Task Un_lote_rechazado_no_publica_nada_y_el_listado_se_recorre_con_su_cursor()
    {
        RequireApi();
        var url = await ImportAsync(",AR,ROS,Rosario,Rosario,S,AI,1-------,0401,,,\n");
        var (_, version) = await WaitForAsync(url, "ReadyForReview");

        using var rejected = await ReviewAsync(url + "/reject", version, new { reason = "Archivo equivocado" });

        rejected.StatusCode.Should().Be(HttpStatusCode.NoContent, await rejected.Content.ReadAsStringAsync(Ct));
        VersionOf(rejected).Should().Be(version + 1);
        (await WaitForAsync(url, "Rejected")).Version.Should().Be(version + 1);
        using var port = await SendAsync(Get(InternalUrl + "ARROS"));
        port.StatusCode.Should().Be(HttpStatusCode.NotFound);

        await ImportAsync(",AR,BUE,Buenos Aires,Buenos Aires,C,AI,1-------,0401,,,\n");
        using var first = await SendAsync(Get(ImportsUrl + "?sourceCode=UNECE&limit=1"));
        var page = await JsonOf(first);
        page.GetProperty("hasMore").GetBoolean().Should().BeTrue();
        using var second = await SendAsync(Get($"{ImportsUrl}?sourceCode=UNECE&limit=1&cursor={page.GetProperty("nextCursor").GetString()}"));
        var next = (await JsonOf(second)).GetProperty("items").EnumerateArray().Should().ContainSingle().Subject;
        next.GetProperty("id").GetGuid().Should().NotBe(page.GetProperty("items")[0].GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task Un_archivo_ya_aplicado_se_vuelve_a_subir_cuando_MDM_ya_tiene_el_pais_que_le_faltaba()
    {
        RequireApi();
        const string Csv = ",SR,PBM,Paramaribo,Paramaribo,PM,AI,1-------,0401,,,\n";
        async Task ShouldBeDuplicateAsync()
        {
            using var repeated = await UploadAsync(Encoding.UTF8.GetBytes(Csv), Metadata);
            await ShouldBeProblemAsync(repeated, HttpStatusCode.Conflict, "geo.import.duplicate_file");
        }

        async Task ApplyAsync(string url, string count)
        {
            var (batch, version) = await WaitForAsync(url, "ReadyForReview");
            batch.GetProperty("counts").GetProperty(count).GetInt32().Should().Be(1);
            await ShouldBeDuplicateAsync();
            (await ReviewAsync(url + "/approve", version)).Dispose();
            await WaitForAsync(url, "Applied");
            await ShouldBeDuplicateAsync();
        }

        await ApplyAsync(await ImportAsync(Csv), "errors");
        var suriname = new { alpha2 = "SR", alpha3 = "SUR", numeric = "740", officialName = "Surinam", englishName = "Suriname", sourceCode = "ISO" };
        using var country = await SendAsync(new Call(HttpMethod.Post, "/api/v1/geo/countries") { Token = TokenOf("ana"), Body = suriname });
        country.StatusCode.Should().Be(HttpStatusCode.Created, await country.Content.ReadAsStringAsync(Ct));

        await ApplyAsync(await ImportAsync(Csv), "added");

        using var port = await SendAsync(Get(InternalUrl + "SRPBM"));
        port.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    /// <summary>D-126 (3): la edición posterior puede aprobarse mientras el lote del archivo repetido está en revisión.</summary>
    [Fact]
    public async Task Un_archivo_repetido_no_se_aprueba_si_entretanto_se_aprobo_una_edicion_posterior()
    {
        RequireApi();
        const string Old = ",GY,GEO,Georgetown,Georgetown,DE,AI,1-------,0401,,,\n";
        async Task<string> UploadOkAsync(string csv, object metadata)
        {
            using var uploaded = await UploadAsync(Encoding.UTF8.GetBytes(csv), metadata);
            uploaded.StatusCode.Should().Be(HttpStatusCode.Accepted, await uploaded.Content.ReadAsStringAsync(Ct));
            return uploaded.Headers.Location!.ToString();
        }

        async Task ApproveAsync(string url)
        {
            using var approved = await ReviewAsync(url + "/approve", (await WaitForAsync(url, "ReadyForReview")).Version);
            approved.StatusCode.Should().Be(HttpStatusCode.Accepted, await approved.Content.ReadAsStringAsync(Ct));
            await WaitForAsync(url, "Applied");
        }

        // La primera carga deja fuera el país, que MDM aún no tenía.
        await ApproveAsync(await ImportAsync(Old));
        var guyana = new { alpha2 = "GY", alpha3 = "GUY", numeric = "328", officialName = "Guyana", englishName = "Guyana", sourceCode = "ISO" };
        using var country = await SendAsync(new Call(HttpMethod.Post, "/api/v1/geo/countries") { Token = TokenOf("ana"), Body = guyana });
        country.StatusCode.Should().Be(HttpStatusCode.Created, await country.Content.ReadAsStringAsync(Ct));

        // La edición nueva, que ya no publica ese lugar, está en revisión cuando se repite el archivo viejo.
        var later = new { sourceCode = "UNECE", sourceVersion = "2026-2", dataCutoffDate = "2026-12-01", format = "UNLOCODE_CSV", countryCode = "GY" };
        var newer = await UploadOkAsync(",GY,LIN,Linden,Linden,UD,AI,1-------,0401,,,\n", later);
        await WaitForAsync(newer, "ReadyForReview");
        var repeated = await ImportAsync(Old);
        var (batch, version) = await WaitForAsync(repeated, "ReadyForReview");
        batch.GetProperty("counts").GetProperty("added").GetInt32().Should().Be(1);
        await ApproveAsync(newer);

        using var stale = await ReviewAsync(repeated + "/approve", version);
        await ShouldBeProblemAsync(stale, HttpStatusCode.Conflict, "geo.import.stale");
        using var port = await SendAsync(Get(InternalUrl + "GYGEO"));
        port.StatusCode.Should().Be(HttpStatusCode.NotFound);

        // Sin nada de ese país que aplicar, el lote sí se puede cerrar.
        using var listed = await SendAsync(Get(repeated + "/diffs"));
        var diff = (await JsonOf(listed)).GetProperty("items").EnumerateArray().Should().ContainSingle().Subject.GetProperty("id").GetGuid();
        using var decided = await ReviewAsync(repeated + "/diff-decisions", version, new { decisions = new[] { new { diffId = diff, decision = "Exclude" } } });
        decided.StatusCode.Should().Be(HttpStatusCode.NoContent, await decided.Content.ReadAsStringAsync(Ct));
        await ApproveAsync(repeated);
    }

    /// <summary>G-818: una fila que falló al aplicarse se reintenta con el mismo archivo; sin nada nuevo que cargar, sigue el 409.</summary>
    [Fact]
    public async Task Un_archivo_aplicado_con_errores_se_vuelve_a_subir_solo_si_trae_algo_de_lo_que_fallo()
    {
        RequireApi();
        const string Csv = ",HN,PCR,Puerto Cortes,Puerto Cortes,CR,AI,1-------,0401,,,\n,HN,TEA,Tela,Tela,AT,AI,1-------,0401,,,\n";
        var honduras = new { alpha2 = "HN", alpha3 = "HND", numeric = "340", officialName = "Honduras", englishName = "Honduras", sourceCode = "ISO" };
        using var country = await SendAsync(new Call(HttpMethod.Post, "/api/v1/geo/countries") { Token = TokenOf("ana"), Body = honduras });
        country.StatusCode.Should().Be(HttpStatusCode.Created, await country.Content.ReadAsStringAsync(Ct));
        var first = await ImportAsync(Csv);
        (await ReviewAsync(first + "/approve", (await WaitForAsync(first, "ReadyForReview")).Version)).Dispose();
        await WaitForAsync(first, "Applied");

        // Como si Puerto Cortés hubiera fallado; en MDM está igual que en el archivo.
        using var scope = Fixture.Factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        var id = Guid.Parse(first[^36..]);
        await context.ImportDiffs.Where(d => d.ImportId == id && d.CodeValue == "HNPCR").ExecuteUpdateAsync(s => s.SetProperty(d => d.ApplyStatusId, (byte)DiffApplyStatus.Failed.Id), Ct);
        await context.ImportBatches.Where(b => b.Id == id).ExecuteUpdateAsync(s => s.SetProperty(b => b.StatusId, (byte)ImportStatus.AppliedWithErrors.Id), Ct);
        using var nothing = await UploadAsync(Encoding.UTF8.GetBytes(Csv), Metadata);
        await ShouldBeProblemAsync(nothing, HttpStatusCode.Conflict, "geo.import.duplicate_file");

        // Ahora los dos puertos difieren del archivo, pero solo uno había fallado.
        await context.GeoPlaces.Where(p => p.PathSegment == "HNPCR" || p.PathSegment == "HNTEA").ExecuteUpdateAsync(s => s.SetProperty(p => p.IataCode, "XXX"), Ct);
        var retry = await ImportAsync(Csv);
        var (batch, version) = await WaitForAsync(retry, "ReadyForReview");
        batch.GetProperty("counts").GetProperty("changed").GetInt32().Should().Be(1);
        batch.GetProperty("counts").GetProperty("removed").GetInt32().Should().Be(0);
        using var diffs = await SendAsync(Get(retry + "/diffs"));
        var diff = (await JsonOf(diffs)).GetProperty("items").EnumerateArray().Should().ContainSingle().Subject;
        diff.GetProperty("codeValue").GetString().Should().Be("HNPCR");

        // Solo cambia el código IATA, pero la fila falló: hay que decidirla antes de aprobar (G-841).
        diff.GetProperty("requiresDecision").GetBoolean().Should().BeTrue();
        using var undecided = await ReviewAsync(retry + "/approve", version);
        await ShouldBeProblemAsync(undecided, HttpStatusCode.Conflict, "geo.import.not_reviewed");
        using var decided = await ReviewAsync(retry + "/diff-decisions", version, new { decisions = new[] { new { diffId = diff.GetProperty("id").GetGuid(), decision = "Accept" } } });
        decided.StatusCode.Should().Be(HttpStatusCode.NoContent, await decided.Content.ReadAsStringAsync(Ct));
        using var approved = await ReviewAsync(retry + "/approve", VersionOf(decided));
        approved.StatusCode.Should().Be(HttpStatusCode.Accepted, await approved.Content.ReadAsStringAsync(Ct));
        await WaitForAsync(retry, "Applied");
        using var again = await UploadAsync(Encoding.UTF8.GetBytes(Csv), Metadata);
        await ShouldBeProblemAsync(again, HttpStatusCode.Conflict, "geo.import.duplicate_file");
    }

    [Fact]
    public async Task Una_subida_que_no_se_puede_leer_se_rechaza_con_su_motivo()
    {
        RequireApi();
        var csv = Encoding.UTF8.GetBytes(",PY,ASU,Asuncion,Asuncion,,AI,1,,,,\n");

        using var noMetadata = await UploadAsync(csv, null);
        await ShouldBeProblemAsync(noMetadata, HttpStatusCode.BadRequest, "validation.failed");
        using var empty = await UploadAsync([], Metadata);
        await ShouldBeProblemAsync(empty, HttpStatusCode.BadRequest, "validation.failed");
        using var excel = await UploadAsync(csv, Metadata, "unlocode.xlsx");
        excel.StatusCode.Should().Be(HttpStatusCode.UnsupportedMediaType);
        using var other = await UploadAsync(Encoding.UTF8.GetBytes("hola"), Metadata);
        await ShouldBeProblemAsync(other, HttpStatusCode.UnprocessableEntity, "geo.import.file_unsupported");
        using var json = await SendAsync(new Call(HttpMethod.Post, ImportsUrl) { Token = TokenOf("ana"), Body = new { } });
        json.StatusCode.Should().Be(HttpStatusCode.UnsupportedMediaType);
        (await UploadAsync(csv, Metadata)).Dispose();
        using var twice = await UploadAsync(csv, Metadata);
        await ShouldBeProblemAsync(twice, HttpStatusCode.Conflict, "geo.import.duplicate_file");
    }

    [Fact]
    public async Task Un_archivo_de_mas_de_un_mega_se_admite_solo_al_importar_y_hasta_50()
    {
        RequireApi();
        var padding = Encoding.UTF8.GetBytes(",BO,LPB,La Paz,La Paz,L,AI,---4----,0401,,,\n" + new string('\n', 2 * 1024 * 1024));

        using var accepted = await UploadAsync(padding, Metadata);
        using var tooBig = await UploadAsync(new byte[(50 * 1024 * 1024) + 1], Metadata);

        accepted.StatusCode.Should().Be(HttpStatusCode.Accepted);
        await ShouldBeProblemAsync(tooBig, HttpStatusCode.RequestEntityTooLarge, "request.payload_too_large");
    }

    [Fact]
    public async Task Las_listas_exigen_filtro_y_un_distrito_no_es_un_lugar_de_comercio()
    {
        RequireApi();
        using var lists = await SendAsync(Get(ImportsUrl));
        await ShouldBeProblemAsync(lists, HttpStatusCode.UnprocessableEntity, "validation.filter_required");
        using var ports = await SendAsync(Get(TradeUrl + "?uneceStatus=AI"));
        (await JsonOf(ports)).GetProperty("requiredFilters").GetArrayLength().Should().Be(3);
        using var place = await SendAsync(Get("/api/v1/geo/places/resolve?value=150122&scheme=UBIGEO-INEI"));
        var district = (await JsonOf(place)).GetProperty("place").GetProperty("id").GetGuid();
        using var detail = await SendAsync(Get($"{TradeUrl}/{district}"));
        await ShouldBeProblemAsync(detail, HttpStatusCode.UnprocessableEntity, "geo.trade_location.not_trade_location");
        using var malformed = await SendAsync(Get(InternalUrl + "no-es-codigo"));
        await ShouldBeProblemAsync(malformed, HttpStatusCode.NotFound, "common.not_found");
        using var missing = await SendAsync(Get($"{ImportsUrl}/{Guid.NewGuid()}"));
        await ShouldBeProblemAsync(missing, HttpStatusCode.NotFound, "common.not_found");
    }
}

using System.Net;
using System.Net.Http.Json;
using Doukast.Tenancy.Projection;
using FluentAssertions;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Mdm.Infrastructure.TenantErasures;
using Mdm.Presentation.Endpoints.Health;
using Mdm.Presentation.IntegrationTest.Support;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>
/// D-127: mientras se borran los datos de un tenant, la API no lo atiende, y los demás siguen igual. El proceso que borra está parado: la fila no
/// toca hasta mucho después, y la prueba decide cuándo termina.
/// </summary>
[Collection(MdmApiCollection.Name)]
public sealed class TenantErasureE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture), IAsyncDisposable
{
    private const string InProgress = "tenant.data_erasure_in_progress";
    private static readonly Uri Probe = new("/health/tenant-erasures", UriKind.Relative);

    private readonly Guid _tenant = Guid.NewGuid();

    private Call List(Guid? tenant = null) => new(HttpMethod.Get, $"{PartiesUrl}?search=org") { Token = TokenOf(tenant ?? _tenant) };

    private string TokenOf(Guid tenant) => Fixture.Issue(new TokenSpec { TenantClaim = tenant.ToString(), Subject = "usuario-" + Unique });

    private async Task InDatabaseAsync(Func<MdmDbContext, Task> work)
    {
        await using var scope = Fixture.Factory.Services.CreateAsyncScope();
        await work(scope.ServiceProvider.GetRequiredService<MdmDbContext>());
    }

    /// <summary>Pendiente y sin tocar hasta mañana.</summary>
    private Task OrderAsync(DateTimeOffset? progressAt = null) => InDatabaseAsync(async db =>
    {
        var now = DateTimeOffset.UtcNow;
        db.TenantErasures.Add(new TenantErasureRecord { TenantId = _tenant, CreatedUntil = now, RequestedAt = now, Revision = 1, NextAttemptAt = now.AddDays(1), LastProgressAt = progressAt ?? now });
        await db.SaveChangesAsync(Ct);
    });

    public async ValueTask DisposeAsync()
    {
        if (Fixture.IsAvailable)
        {
            await InDatabaseAsync(db => db.TenantErasures.Where(e => e.TenantId == _tenant).ExecuteDeleteAsync(CancellationToken.None));
        }
    }

    [Fact]
    public async Task Leer_y_escribir_es_503_hasta_que_termina_y_otro_tenant_opera()
    {
        RequireApi();
        await Fixture.ProjectTenantAsync(_tenant);
        await OrderAsync();

        using (var read = await SendAsync(List()))
        {
            await ShouldBeProblemAsync(read, HttpStatusCode.ServiceUnavailable, InProgress);
            read.Headers.RetryAfter!.Delta.Should().Be(TimeSpan.FromSeconds(30));
        }

        using (var write = await SendAsync(new Call(HttpMethod.Post, "/api/v1/locations") { Token = TokenOf(_tenant), Body = new { code = NewCode("E"), name = "Patio" } }))
        {
            await ShouldBeProblemAsync(write, HttpStatusCode.ServiceUnavailable, InProgress);
        }

        using (var other = await SendAsync(List(TestJwtIssuer.TenantA)))
        {
            other.StatusCode.Should().Be(HttpStatusCode.OK);
        }

        using (var health = await Client.GetAsync(new Uri("/health", UriKind.Relative), Ct))
        {
            health.StatusCode.Should().Be(HttpStatusCode.OK);
        }

        await InDatabaseAsync(db => db.TenantErasures.Where(e => e.TenantId == _tenant).ExecuteUpdateAsync(s => s.SetProperty(e => e.NextAttemptAt, DateTimeOffset.UtcNow), Ct));
        await UntilOpenAsync();
    }

    /// <summary>
    /// SSM da de baja al tenant y lo vuelve a dar de alta antes de que MDM termine: sigue cerrado, y al abrirse no queda nada de lo anterior. Un
    /// borrado por baja espera dos minutos antes de cerrarse; aquí se adelantan en la fila.
    /// </summary>
    [Fact]
    public async Task Tras_una_baja_y_un_alta_con_el_borrado_a_medias_es_503_hasta_que_termina()
    {
        RequireApi();
        await Fixture.ProjectTenantAsync(_tenant);
        var body = new { code = NewCode("E"), name = "Patio", locationTypeCode = "WAREHOUSE", countryCode = "CO", address = new { line1 = "Cra. 1", localityText = "Cartagena" } };
        using (var created = await SendAsync(new Call(HttpMethod.Post, "/api/v1/locations") { Token = TokenOf(_tenant), Body = body }))
        {
            created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync(Ct));
        }

        await Fixture.ProjectTenantAsync(_tenant, TenantStatuses.Deleted);
        await using (var scope = Fixture.Factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<ITenantDataEraser>().EraseAsync(new TenantErasure(_tenant, null), Ct);
        }

        using (var deleted = await SendAsync(List()))
        {
            await ShouldBeProblemAsync(deleted, HttpStatusCode.Forbidden, TenantProjectionGuard.NotOperativeCode);
        }

        await Fixture.ProjectTenantAsync(_tenant);
        await Fixture.Factory.Services.GetRequiredService<TenantErasureProcessor>().ProcessNextAsync(Ct);
        using (var halfway = await SendAsync(List()))
        {
            await ShouldBeProblemAsync(halfway, HttpStatusCode.ServiceUnavailable, InProgress);
        }

        await InDatabaseAsync(db => db.TenantErasures.Where(e => e.TenantId == _tenant).ExecuteUpdateAsync(
            s => s.SetProperty(e => e.RequestedAt, DateTimeOffset.UtcNow.AddMinutes(-3)).SetProperty(e => e.NextAttemptAt, DateTimeOffset.UtcNow), Ct));
        await UntilOpenAsync();

        using var locations = await SendAsync(new Call(HttpMethod.Get, "/api/v1/locations?search=" + Unique) { Token = TokenOf(_tenant) });
        locations.StatusCode.Should().Be(HttpStatusCode.OK);
        (await JsonOf(locations)).GetProperty("items").GetArrayLength().Should().Be(0);
    }

    /// <summary>Lo trabaja la prueba o, si lo cogió antes, el proceso de la propia API.</summary>
    private async Task UntilOpenAsync()
    {
        var processor = Fixture.Factory.Services.GetRequiredService<TenantErasureProcessor>();
        for (var i = 0; i < 50; i++)
        {
            await processor.ProcessNextAsync(Ct);
            using var again = await SendAsync(List());
            if (again.StatusCode == HttpStatusCode.OK)
            {
                return;
            }

            await Task.Delay(200, Ct);
        }

        Assert.Fail("El tenant sigue cerrado después de borrar.");
    }

    [Theory]
    [InlineData("en", "The company's data is being deleted")]
    [InlineData("es", "Se están borrando los datos de la empresa")]
    public async Task El_aviso_va_en_el_idioma_pedido(string language, string title)
    {
        RequireApi();
        await Fixture.ProjectTenantAsync(_tenant);
        await OrderAsync();
        Client.DefaultRequestHeaders.AcceptLanguage.ParseAdd(language);

        using var response = await SendAsync(List());

        response.Content.Headers.ContentLanguage.Should().Equal(language);
        (await JsonOf(response)).GetProperty("title").GetString().Should().Be(title);
    }

    [Fact]
    public async Task Un_tenant_eliminado_sigue_siendo_403()
    {
        RequireApi();
        await Fixture.ProjectTenantAsync(_tenant, TenantStatuses.Deleted);
        await OrderAsync();

        using var response = await SendAsync(List());

        await ShouldBeProblemAsync(response, HttpStatusCode.Forbidden, TenantProjectionGuard.NotOperativeCode);
    }

    [Fact]
    public async Task La_sonda_avisa_de_un_borrado_que_no_avanza_sin_decir_cual()
    {
        RequireApi();
        await OrderAsync(DateTimeOffset.UtcNow.AddMinutes(-16));

        using var response = await Client.GetAsync(Probe, Ct);

        response.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        var body = await response.Content.ReadFromJsonAsync<TenantErasuresResponse>(Ct);
        body.Should().Match<TenantErasuresResponse>(b => b.Estado == "stalled" && b.Pending >= 1 && b.StalledSeconds > 15 * 60);
        (await response.Content.ReadAsStringAsync(Ct)).Should().NotContain(_tenant.ToString());
    }
}

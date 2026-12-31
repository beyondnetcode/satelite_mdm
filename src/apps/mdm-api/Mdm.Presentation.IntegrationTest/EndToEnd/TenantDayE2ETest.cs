using System.Net;
using Doukast.Tenancy.Projection;
using FluentAssertions;
using Mdm.Application.Common;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>El «hoy» de las vigencias es el del tenant (G-731).</summary>
[Collection(MdmApiCollection.Name)]
public sealed class TenantDayE2ETest(MdmApiFixture fixture) : EndToEndTestBase(fixture)
{
    [Fact]
    public async Task Un_identificador_sin_fecha_empieza_el_dia_de_la_zona_del_tenant()
    {
        RequireApi();
        var platformDay = BusinessClock.PlatformToday(TimeProvider.System);
        // A toda hora, al menos una de las dos zonas extremas está en otro día que Lima.
        var (zone, day) = new[] { "Pacific/Kiritimati", "Etc/GMT+12" }
            .Select(z => (Zone: z, Day: DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(z)).DateTime)))
            .First(x => x.Day != platformDay);
        var tenant = Guid.NewGuid();
        await Fixture.ProjectRegionAsync(tenant, new TenantRegion("CL", zone, "es-CL", "dd/MM/yyyy", "h23", 1, "CLP", "metric"));
        var token = Fixture.Issue(new TokenSpec { TenantClaim = tenant.ToString() });

        var body = new { type = "ORGANIZATION", code = NewCode(), legalName = "Compañía", primaryIdentifier = new { countryCode = "PE", schemeCode = "PE-RUC", value = NewRuc() } };

        using var created = await SendAsync(new Call(HttpMethod.Post, PartiesUrl) { Body = body, Token = token });
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync(Ct));
        using var read = await SendAsync(new Call(HttpMethod.Get, created.Headers.Location!.ToString()) { Token = token });

        var identifier = (await JsonOf(read)).GetProperty("identifiers")[0];
        identifier.GetProperty("validFrom").GetString().Should().Be(day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture));
        identifier.GetProperty("isCurrent").GetBoolean().Should().BeTrue();
    }
}

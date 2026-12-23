using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Geography;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Datos de la plataforma multipaís (D-068, D-069) contra SQL Server real: carga inicial, escritura y concurrencia.</summary>
[Collection(MsSqlCollection.Name)]
public sealed class DatosDeReferenciaTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly RegionalSettingsInput Input = new(["EUR", "USD"], ["Atlantic/Canary", "Europe/Madrid"], "es-ES", "metric", 1, "h23");

    [Fact]
    public async Task La_carga_inicial_trae_los_catalogos_y_nueve_paises_con_su_region_valida()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var store = new ReferenceReadStore(context);

        (await store.ListCurrenciesAsync(includeInactive: false, CancellationToken.None)).Should().HaveCount(13).And.BeInAscendingOrder(c => c.Code);
        (await store.ListCurrenciesAsync(includeInactive: true, CancellationToken.None)).Should().Contain(c => c.Code == "PAB" && !c.IsActive);
        (await store.ListUnitsOfMeasureAsync(includeInactive: false, CancellationToken.None)).Should().HaveCount(11);

        var repository = new CountryRegionRepository(context);
        foreach (var alpha2 in new[] { "AR", "BO", "BR", "CL", "CN", "CO", "EC", "PE", "US" })
        {
            var id = await repository.FindCountryAsync(alpha2);
            // Load valida: cada zona y cada etiqueta de la carga existen de verdad.
            (await repository.GetAsync(id!))!.Version.Should().Be(1, alpha2);
        }
    }

    [Fact]
    public async Task El_factor_se_guarda_exacto()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();

        var units = await new ReferenceReadStore(context).ListUnitsOfMeasureAsync(includeInactive: true, CancellationToken.None);

        units.Single(u => u.Code == "CUBIC_FOOT").Factor.Should().Be(0.028316846592m);
        units.Single(u => u.Code == "POUND").Factor.Should().Be(0.45359237m);
        units.Single(u => u.Code == "CONTAINER").Factor.Should().BeNull();
    }

    [Fact]
    public async Task Los_ve_igual_cualquier_tenant()
    {
        RequireSqlServer();
        await using var other = Fixture.CreateContext(MsSqlContainerFixture.ProjectedTenants[1]);

        (await new ReferenceReadStore(other).ListCountriesAsync(CancellationToken.None)).Should().Contain(c => c.Alpha2 == "PE");
    }

    [Fact]
    public async Task Declarar_cambiar_y_reordenar_se_leen_de_vuelta_con_un_asiento_cada_vez()
    {
        RequireSqlServer();
        var country = await NewCountryAsync("ES", "ESP", "724");

        await SaveAsync(country, Input);
        await SaveAsync(country, Input with { CurrencyCodes = ["USD", "EUR", "PEN"], TimeZones = ["Europe/Madrid"] });

        await using var context = Fixture.CreateContext();
        var region = (await new CountryRegionRepository(context).GetAsync(country))!;
        region.Version.Should().Be(2);
        region.Settings.CurrencyCodes.Should().Equal("USD", "EUR", "PEN");
        region.Settings.TimeZones.Should().Equal("Europe/Madrid");
        var id = country.GetValue();
        var entries = await context.AuditEntries.Where(a => a.CountryId == id).OrderBy(a => a.OccurredAt).ToListAsync();
        entries.Should().HaveCount(2).And.OnlyContain(a => a.OrganizationId == null && a.TenantId == MsSqlContainerFixture.DefaultTenant);
    }

    [Fact]
    public async Task Dos_cambios_a_la_vez_no_se_pisan()
    {
        RequireSqlServer();
        var country = await NewCountryAsync("PT", "PRT", "620");
        await SaveAsync(country, Input);
        await using var first = Fixture.CreateContext();
        await using var second = Fixture.CreateContext();
        var (firstRegions, secondRegions) = (new CountryRegionRepository(first), new CountryRegionRepository(second));
        var mine = (await firstRegions.GetAsync(country))!;
        var theirs = (await secondRegions.GetAsync(country))!;

        await ChangeAsync(second, theirs, "PEN");
        var act = () => ChangeAsync(first, mine, "BRL");

        await act.Should().ThrowAsync<ConcurrencyConflictException>();
    }

    [Fact]
    public async Task Dos_primeras_declaraciones_a_la_vez_chocan_en_la_clave_del_pais()
    {
        RequireSqlServer();
        var country = await NewCountryAsync("IT", "ITA", "380");
        await SaveAsync(country, Input);
        await using var context = Fixture.CreateContext();
        await new CountryRegionRepository(context).AddAsync(CountryRegion.Declare(country, RegionalSettings.Create(Input).Value, Actor).Value);

        var act = () => new SqlServerTenantRepository(context).SaveChangesAsync();

        (await act.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(DuplicateKeyConflictException.CountryRegion);
    }

    [Fact]
    public async Task El_motor_rechaza_un_asiento_sin_organizacion_ni_pais()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        new SqlServerAuditTrail(context, TimeProvider.System).Append(new AuditEntry("prueba", null, null, "prueba", null));

        var act = () => context.SaveChangesAsync();

        (await act.Should().ThrowAsync<DbUpdateException>()).Which.InnerException!.Message.Should().Contain("CK_AuditEntries_Subject");
    }

    private static async Task ChangeAsync(MdmDbContext context, CountryRegion region, string currency)
    {
        region.Change(RegionalSettings.Create(Input with { CurrencyCodes = [currency] }).Value, Actor).IsSuccess.Should().BeTrue();
        await new CountryRegionRepository(context).UpdateAsync(region);
        await new SqlServerTenantRepository(context).SaveChangesAsync();
    }

    /// <summary>Un país propio de la prueba: la base se comparte y los de la carga inicial no se tocan.</summary>
    private async Task<CountryId> NewCountryAsync(string alpha2, string alpha3, string numeric)
    {
        await using var context = Fixture.CreateContext();
        var record = new CountryRecord
        {
            Id = Guid.NewGuid(),
            Alpha2 = alpha2,
            Alpha3 = alpha3,
            NumericCode = numeric,
            OfficialName = "País " + alpha2,
            StatusId = 1,
            Version = 1,
            CreatedBy = "prueba",
            CreatedAt = DateTimeOffset.UtcNow,
        };
        context.Countries.Add(record);
        await context.SaveChangesAsync();
        return CountryId.Load(record.Id);
    }

    /// <summary>Declara o cambia, con su asiento, en una sola transacción, como el caso de uso.</summary>
    private async Task SaveAsync(CountryId country, RegionalSettingsInput input)
    {
        await using var context = Fixture.CreateContext();
        var repository = new CountryRegionRepository(context);
        var settings = RegionalSettings.Create(input).Value;
        if (await repository.GetAsync(country) is { } region)
        {
            region.Change(settings, Actor).IsSuccess.Should().BeTrue();
            await repository.UpdateAsync(region);
        }
        else
        {
            await repository.AddAsync(CountryRegion.Declare(country, settings, Actor).Value);
        }

        new SqlServerAuditTrail(context, TimeProvider.System)
            .Append(new AuditEntry(AuditActions.CountryRegionChanged, null, null, "prueba", null) { CountryId = country.GetValue() });
        await new SqlServerTenantRepository(context).SaveChangesAsync();
    }
}

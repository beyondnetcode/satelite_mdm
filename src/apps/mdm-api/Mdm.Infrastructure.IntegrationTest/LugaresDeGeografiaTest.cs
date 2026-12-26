using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Geography.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Lugares (D-075) contra SQL Server real: la carga de Perú y Chile y su consulta con el mismo código. Solo lee.</summary>
[Collection(MsSqlCollection.Name)]
public sealed class LugaresDeGeografiaTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateOnly Today = new(2026, 12, 25);
    private static readonly PlaceFilter All = new(Today) { Statuses = [PlaceStatus.Active, PlaceStatus.Inactive] };

    [Theory]
    [InlineData("PE", "UBIGEO-INEI", "Departamento:25|Provincia:196|Distrito:1874")]
    [InlineData("CL", "CUT-CL", "Región:16|Provincia:56|Comuna:346")]
    public async Task Cada_pais_tiene_su_escalera_completa(string country, string scheme, string expected)
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();

        var schema = (await new PlaceReadStore(context).GetTerritorialSchemaAsync(country, CancellationToken.None))!;

        string.Join('|', schema.Levels.Select(l => $"{l.LocalLabel}:{l.PlaceCount}")).Should().Be(expected);
        schema.Levels.Select(l => l.CanonicalLabel).Should().Equal("ADM1", "ADM2", "ADM3");
        schema.Levels.Should().OnlyContain(l => l.CanonicalSchemeCode == scheme);
        schema.Levels.Single(l => l.IsAddressLevel).Order.Should().Be(3);
    }

    [Fact]
    public async Task Todo_lugar_cuelga_de_su_padre_y_tiene_nombre_y_codigo()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();

        var places = await context.GeoPlaces.AsNoTracking().ToListAsync();
        var byId = places.ToDictionary(p => p.Id);

        places.Should().HaveCount(9 + 2095 + 418);
        places.Where(p => p.ParentId is { } parent && (p.Path != $"{byId[parent].Path}/{p.PathSegment}" || p.LevelOrder != byId[parent].LevelOrder + 1)).Should().BeEmpty();
        (await context.GeoPlaces.CountAsync(p => !p.Names.Any(n => n.KindId == 1 && n.Name == p.OfficialName) || !p.Codes.Any())).Should().Be(0);
        (await context.OfficialCodes.CountAsync()).Should().Be((9 * 3) + 2095 + 418);
        (await context.SourceLicenses.CountAsync(s => s.RedistributionId != 1)).Should().Be(0, "ninguna licencia está confirmada");
        (await context.SourceLicenses.Where(s => s.PermitsStorage).Select(s => s.Code).ToListAsync()).Should().Equal("AMAZON_LOCATION");
    }

    [Theory]
    [InlineData("150122", "UBIGEO-INEI Distrito", "Miraflores › Lima › Lima › Perú")]
    [InlineData("13120", "CUT-CL Comuna", "Ñuñoa › Santiago › Metropolitana de Santiago › Chile")]
    public async Task La_misma_consulta_da_la_ficha_en_los_dos_paises(string code, string schemeAndLabel, string path)
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var store = new PlaceReadStore(context);

        var match = (await store.FindByCodeAsync(new CodeLookup(code, null, Today), CancellationToken.None)).Should().ContainSingle().Subject;
        var place = (await store.GetAsync(new PlaceLookup(match.PlaceId, Today, Full: true), CancellationToken.None))!;

        $"{match.Code.SchemeCode} {place.LevelLabel}".Should().Be(schemeAndLabel);
        place.Node.DisplayPath.Should().Be(path);
        place.Node.Self.CanonicalCode!.Value.Should().Be(code);
        place.Node.Ancestors.Should().HaveCount(3).And.OnlyContain(a => a.CanonicalCode != null);
        place.Codes.Should().ContainSingle(c => c.IsCanonical && c.License.Redistribution == "InternalOnly");
        place.ValidFrom.Should().BeNull("la fuente no dice desde cuándo");
        place.IsCurrent.Should().BeTrue();
        place.ChildCount.Should().Be(0);
    }

    [Fact]
    public async Task El_mismo_codigo_en_dos_paises_da_los_dos_y_con_esquema_uno()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var store = new PlaceReadStore(context);

        (await store.FindByCodeAsync(new CodeLookup("15", null, Today), CancellationToken.None)).Select(m => m.Code.SchemeCode).Should().Equal("CUT-CL", "UBIGEO-INEI");
        (await store.FindByCodeAsync(new CodeLookup("15", "CUT-CL", Today), CancellationToken.None)).Should().ContainSingle();
    }

    [Fact]
    public async Task Se_busca_sin_tildes_por_el_comienzo_de_una_palabra_y_dice_que_nombre_coincidio()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var store = new PlaceReadStore(context);

        var nunoa = await store.ListAsync(All with { Name = "NUNO" }, new PlaceWindow(50), CancellationToken.None);
        var miraflores = await store.ListAsync(All with { Name = "MIRAFLORES", CountryCode = "PE", PathPrefix = "PE/15" }, new PlaceWindow(50), CancellationToken.None);
        var brazil = await store.ListAsync(All with { Name = "BRAZIL" }, new PlaceWindow(50), CancellationToken.None);

        nunoa.Items.Should().ContainSingle(p => p.Node.Self.OfficialName == "Ñuñoa" && p.MatchedName == null);
        miraflores.Items.Select(p => p.Node.Self.OfficialName).Should().Contain(["Miraflores", "San Juan de Miraflores"]);
        brazil.Items.Should().ContainSingle(p => p.Node.Self.OfficialName == "Brasil" && p.MatchedName == "Brazil");
    }

    [Fact]
    public async Task Los_filtros_acotan_por_padre_nivel_codigo_y_uso_en_direcciones()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var store = new PlaceReadStore(context);
        var region = (await store.FindByCodeAsync(new CodeLookup("13", "CUT-CL", Today), CancellationToken.None)).Single().PlaceId;

        (await CountAsync(All with { ParentId = region })).Should().Be(6);
        (await CountAsync(All with { CountryCode = "CL", Level = 1 })).Should().Be(16);
        (await CountAsync(All with { CountryCode = "CL", UsableForAddresses = true })).Should().Be(346);
        (await CountAsync(All with { CodeValue = "13", SchemeCode = "CUT-CL" })).Should().Be(1);
        (await CountAsync(All with { PathPrefix = "PE", Type = PlaceType.Country })).Should().Be(1);
        (await CountAsync(All with { CountryCode = "PE", Statuses = [PlaceStatus.Historical] })).Should().Be(0);

        async Task<int> CountAsync(PlaceFilter filter) =>
            (await store.ListAsync(filter, new PlaceWindow(1, WithTotal: true), CancellationToken.None)).TotalCount!.Value;
    }

    [Theory]
    [InlineData(PlaceSort.Name, false)]
    [InlineData(PlaceSort.Name, true)]
    [InlineData(PlaceSort.Path, false)]
    [InlineData(PlaceSort.UpdatedAt, true)]
    public async Task Por_cursor_se_recorre_todo_sin_repetir_ni_saltar(PlaceSort sort, bool descending)
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var store = new PlaceReadStore(context);
        var filter = All with { CountryCode = "CL", Sort = sort, Descending = descending };

        var seen = new List<Guid>();
        PlacePosition? after = null;
        do
        {
            var rows = await store.ListAsync(filter, new PlaceWindow(100, after), CancellationToken.None);
            seen.AddRange(rows.Items.Select(p => p.Node.Self.Id));
            after = rows.Last;
        }
        while (after is not null);

        seen.Should().HaveCount(419).And.OnlyHaveUniqueItems();
        var whole = await store.ListAsync(filter, new PlaceWindow(500), CancellationToken.None);
        seen.Should().Equal(whole.Items.Select(p => p.Node.Self.Id));
    }

    [Fact]
    public async Task La_ficha_del_pais_trae_sus_codigos_y_el_resumen_de_su_escalera()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var store = new ReferenceReadStore(context);

        var chile = (await store.GetCountryAsync("CL", Today, CancellationToken.None))!;
        var brazil = (await store.GetCountryAsync("BR", Today, CancellationToken.None))!;

        chile.Codes.Select(c => (c.SchemeCode, c.Value, c.IsCanonical)).Should().Equal(
            ("ISO-3166-1-A2", "CL", true), ("ISO-3166-1-A3", "CHL", false), ("ISO-3166-1-N", "152", false));
        chile.Summary.LevelCount.Should().Be(3);
        chile.Schema!.UsesPostalCode.Should().BeTrue();
        brazil.Schema.Should().BeNull();
        brazil.Codes.Should().HaveCount(3);
    }

    [Fact]
    public async Task El_motor_no_deja_dar_el_mismo_codigo_a_dos_lugares()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();

        // Se deshace siempre: la base se comparte entre pruebas.
        await using var transaction = await context.Database.BeginTransactionAsync();
        var act = () => context.Database.ExecuteSqlRawAsync(
            "UPDATE c SET [Value] = '150101' FROM [mdm_geo].[OfficialCodes] c JOIN [mdm_geo].[CodeSchemes] s ON s.[Id] = c.[SchemeId] "
            + "WHERE s.[Code] = 'UBIGEO-INEI' AND c.[Value] = '150122'");

        (await act.Should().ThrowAsync<Microsoft.Data.SqlClient.SqlException>()).Which.Message.Should().Contain("UX_OfficialCodes_SchemeId_Value");
    }
}

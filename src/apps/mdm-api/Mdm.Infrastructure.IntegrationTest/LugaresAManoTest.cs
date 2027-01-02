using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>D-117 contra SQL Server real: lo que se registra o cambia a mano se guarda entero, publica su estado y espera su turno. Con base propia, porque cambia lugares.</summary>
[Collection(OwnMsSqlCollection.Name)]
public sealed class LugaresAManoTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly SourceCitation Unece = new("UNECE", "2026-1");

    private static NewPort Port(string code) => new(code, "Cartagena de Indias", new TradeData([TradeFunction.Seaport, TradeFunction.Road], UneceStatus.Ai) { StatusDate = new DateOnly(2025, 1, 1) })
    {
        PlainName = "Cartagena",
        Point = new PlacePoint(10.4m, -75.5m, GeoPrecision.Locality, Unece),
        Source = Unece,
    };

    private async Task<Guid> RegisterAsync(Func<PlaceParent?, Result<GeoPlace>> register, Guid parent)
    {
        await using var context = Fixture.CreateContext();
        await using var repository = new GeoPlaceRepository(context);
        await repository.LockTreeAsync(CancellationToken.None);
        var place = register(await repository.GetParentAsync(parent, CancellationToken.None)).Value;
        await repository.AddAsync(place, "ana", CancellationToken.None);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(CancellationToken.None);
        return place.State.Id;
    }

    private async Task<string?> ChangeAsync(Guid id, Func<GeoPlace, GeoPlaceRepository, Task<Result>> change)
    {
        await using var context = Fixture.CreateContext();
        await using var repository = new GeoPlaceRepository(context);
        var place = (await repository.GetAsync(id, CancellationToken.None))!;
        var outcome = await change(place, repository);
        if (outcome.IsFailure)
        {
            return outcome.Error;
        }

        await repository.UpdateAsync(place, "bruno", CancellationToken.None);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(CancellationToken.None);
        return null;
    }

    private Task<string?> DeactivateAsync(Guid id) => ChangeAsync(id, async (p, r) => p.Deactivate(await r.GetUseAsync(id, CancellationToken.None)));

    private async Task<Guid> CountryAsync(string code)
    {
        await using var context = Fixture.CreateContext();
        return await context.Countries.Where(c => c.Alpha2 == code).Select(c => c.Id).SingleAsync();
    }

    private async Task<List<OutboxMessageRecord>> MessagesAsync(Guid id)
    {
        await using var context = Fixture.CreateContext();
        return await context.OutboxMessages.IgnoreQueryFilters().AsNoTracking().Where(m => m.Key == id.ToString()).OrderBy(m => m.Position).ToListAsync();
    }

    [Fact]
    public async Task Un_puerto_se_guarda_entero_y_cada_cambio_publica_su_estado()
    {
        RequireSqlServer();
        var country = await CountryAsync("CO");
        var id = await RegisterAsync(parent => GeoPlace.RegisterPort(Port("COCTG"), parent), country);

        (await ChangeAsync(id, (p, _) => Task.FromResult(p.ChangeTrade(new TradeData([TradeFunction.Road, TradeFunction.Airport], UneceStatus.Rl) { IataCode = "CTG" })))).Should().BeNull();
        (await DeactivateAsync(id)).Should().BeNull();

        await using var context = Fixture.CreateContext();
        var row = await context.GeoPlaces.AsNoTracking().Include(p => p.Functions).Include(p => p.Names).Include(p => p.Codes).AsSplitQuery().SingleAsync(p => p.Id == id);
        row.Should().Match<GeoPlaceRecord>(p => p.Path == "CO/COCTG" && p.Depth == 1 && p.ParentId == country && p.Version == 3 && p.StatusId == PlaceStatus.Inactive.Id
            && p.TradeOriginId == TradeOrigin.Manual.Id && p.UneceStatusDate == new DateOnly(2025, 1, 1) && p.IataCode == "CTG" && p.Latitude == 10.4m && p.CreatedBy == "ana" && p.UpdatedBy == "bruno");
        row.Functions.Select(f => f.FunctionCode).Should().BeEquivalentTo("3", "4");
        row.Names.Should().HaveCount(2).And.OnlyContain(n => n.LanguageCode == "und");
        row.Codes.Should().ContainSingle(c => c.Value == "COCTG");

        var messages = await MessagesAsync(id);
        messages.Should().HaveCount(3);
        messages[0].Payload.Should().Contain("\"sequence\":1").And.Contain("\"Active\"").And.Contain("SEAPORT").And.Contain("\"unLocode\":\"COCTG\"");
        messages[2].Payload.Should().Contain("\"sequence\":3").And.Contain("\"Inactive\"").And.Contain("AIRPORT").And.NotContain("SEAPORT");
    }

    [Fact]
    public async Task Un_pais_se_desactiva_en_sus_dos_tablas_y_solo_sin_lugares_activos()
    {
        RequireSqlServer();

        // Uno propio: en los del catálogo, las importaciones de otras pruebas dejan puertos activos.
        var country = await RegisterAsync(_ => Result<GeoPlace>.Success(GeoPlace.RegisterCountry(new NewCountry("PY", "PRY", "600", Named("Paraguay")) { EnglishName = "Paraguay" })), Guid.Empty);
        var port = await RegisterAsync(parent => GeoPlace.RegisterPort(Port("PYASU"), parent), country);

        (await DeactivateAsync(country)).Should().Be("geo.place.has_children");
        (await DeactivateAsync(port)).Should().BeNull();
        (await DeactivateAsync(country)).Should().BeNull();

        await using var context = Fixture.CreateContext();
        (await context.Countries.AsNoTracking().SingleAsync(c => c.Id == country)).StatusId.Should().Be((byte)PlaceStatus.Inactive.Id);
        var read = (await new ReferenceReadStore(context).GetCountryAsync("PY", new DateOnly(2026, 6, 15), CancellationToken.None))!;
        read.Summary.Version.Should().Be((await context.GeoPlaces.AsNoTracking().SingleAsync(p => p.Id == country)).Version, "el país se cambia con la versión de su lugar");
        (await ChangeAsync(port, async (p, r) => p.Reactivate(await r.GetParentAsync(country, CancellationToken.None)))).Should().Be("geo.place.parent_inactive");
        (await ChangeAsync(country, (p, _) => Task.FromResult(p.Reactivate(null)))).Should().BeNull();
        (await ChangeAsync(port, async (p, r) => p.Reactivate(await r.GetParentAsync(country, CancellationToken.None)))).Should().BeNull();
    }

    [Fact]
    public async Task Quien_cambia_el_arbol_espera_a_que_termine_el_anterior()
    {
        RequireSqlServer();
        await using var first = Fixture.CreateContext();
        await using var second = Fixture.CreateContext();
        var holder = new GeoPlaceRepository(first);
        await using var waiter = new GeoPlaceRepository(second);
        await holder.LockTreeAsync(CancellationToken.None);

        var waiting = waiter.LockTreeAsync(CancellationToken.None);
        await Task.Delay(300, TestContext.Current.CancellationToken);
        waiting.IsCompleted.Should().BeFalse("el turno es de otra petición");

        await holder.DisposeAsync();
        await waiting.WaitAsync(TimeSpan.FromSeconds(10), TestContext.Current.CancellationToken);
    }

    private static NewPlace Named(string name) => new(name, "es") { Source = new SourceCitation("ORG", null) };

    private async Task<Guid> DistrictAsync(string code)
    {
        await using var context = Fixture.CreateContext();
        return await context.OfficialCodes.Where(c => c.Scheme.Code == "UBIGEO-INEI" && c.Value == code).Select(c => c.GeoPlaceId).SingleAsync();
    }

    private async Task<Guid> RegisterDivisionAsync(string code, Guid parent)
    {
        await using var context = Fixture.CreateContext();
        await using var repository = new GeoPlaceRepository(context);
        var container = (await repository.GetParentAsync(parent, CancellationToken.None))!;
        var ubigeo = new SuccessionCode("UBIGEO-INEI", code);
        var facts = (await repository.GetNextLevelAsync(container, CancellationToken.None), await repository.GetCodeFactsAsync(ubigeo, parent, CancellationToken.None));
        facts.Item1.Should().Be(new LevelFacts(true) { SchemeCode = "UBIGEO-INEI", CodeLength = 6 });
        facts.Item2.ParentValue.Should().Be(code[..4]);
        var place = GeoPlace.RegisterDivision(new NewDivision(Named("Distrito nuevo"), ubigeo), container, facts).Value;
        await repository.AddAsync(place, "ana", CancellationToken.None);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(CancellationToken.None);
        (await repository.GetCodeFactsAsync(ubigeo, parent, CancellationToken.None)).IsTaken.Should().BeTrue();
        return place.State.Id;
    }

    [Fact]
    public async Task Una_division_mal_colgada_se_mueve_y_recibe_otro_codigo_y_cada_cambio_se_publica()
    {
        RequireSqlServer();
        var (province, other) = (await DistrictAsync("2504"), await DistrictAsync("2503"));
        var id = await RegisterDivisionAsync("250499", province);
        await using (var context = Fixture.CreateContext())
        {
            // Como si se hubiera cargado bajo otra provincia: hoy el prefijo del código no deja hacerlo a mano.
            await context.GeoPlaces.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.ParentId, other).SetProperty(p => p.Path, "PE/25/2503/250499"));
            await context.Database.ExecuteSqlRawAsync(
                "INSERT INTO [mdm_geo].[CodeSchemes] ([Id],[Code],[Name],[Authority],[AppliesToCountry],[AppliesToAdministrativeDivision],[AppliesToLocality],[AppliesToTradeLocation],[ValuePattern],[MaxLength],[PrefixRuleId],[IsCanonical],[DefaultSourceLicenseId],[IsActive],[Version],[CreatedBy],[CreatedAt],[AuditTimeSpan]) "
                + "SELECT NEWID(),'PRUEBA-DIV','Prueba','Prueba',0,1,0,0,'^[A-Z]{{2}}-[0-9]{{1,3}}$',6,1,0,[Id],1,1,'prueba',SYSDATETIMEOFFSET(),'0' FROM [mdm_geo].[SourceLicenses] WHERE [Code] = 'ORG'");
        }

        Task<string?> MoveAsync(Guid parent) => ChangeAsync(id, async (p, r) =>
            p.Move(await r.GetParentAsync(parent, CancellationToken.None), await r.GetMoveFactsAsync(id, parent, CancellationToken.None)));
        Task<string?> AddCodeAsync(string value) => ChangeAsync(id, async (p, r) =>
        {
            var code = new SuccessionCode("PRUEBA-DIV", value);
            return p.AddCode(new NewPlaceCode(Guid.NewGuid(), code) { Source = new SourceCitation("ORG", null) }, await r.GetCodeFactsAsync(code, p.State.ParentId, CancellationToken.None));
        });

        (await MoveAsync(await DistrictAsync("2501"))).Should().Be("geo.code.hierarchy_mismatch");
        (await MoveAsync(province)).Should().BeNull();
        (await AddCodeAsync("CL-1")).Should().Be("geo.code.country_mismatch");
        (await AddCodeAsync("PE-1")).Should().BeNull();
        (await AddCodeAsync("PE-2")).Should().Be("geo.code.current_exists");

        await using var after = Fixture.CreateContext();
        var row = await after.GeoPlaces.AsNoTracking().Include(p => p.Codes).SingleAsync(p => p.Id == id);
        row.Should().Match<GeoPlaceRecord>(p => p.ParentId == province && p.Path == "PE/25/2504/250499" && p.Depth == 3 && p.LevelOrder == 3 && p.Version == 3);
        row.Codes.Select(c => c.Value).Should().BeEquivalentTo("250499", "PE-1");
        var messages = await MessagesAsync(id);
        messages.Should().HaveCount(3);
        messages[1].Payload.Should().Contain("PE/25/2504/250499");
        messages[2].Payload.Should().Contain("PE-1");
    }

    [Fact]
    public async Task Un_pais_nuevo_sirve_para_registrar_localidades_y_puertos()
    {
        RequireSqlServer();
        var country = await RegisterAsync(_ => Result<GeoPlace>.Success(GeoPlace.RegisterCountry(new NewCountry("UY", "URY", "858", Named("Uruguay")) { EnglishName = "Uruguay" })), Guid.Empty);
        var port = await RegisterAsync(parent => GeoPlace.RegisterPort(Port("UYMVD"), parent), country);
        var locality = await RegisterAsync(parent => GeoPlace.RegisterLocality(Named("Punta del Este"), parent, new SiblingFacts(false, [])), country);

        await using var context = Fixture.CreateContext();
        await using var repository = new GeoPlaceRepository(context);
        (await context.Countries.AsNoTracking().SingleAsync(c => c.Id == country)).Should().Match<CountryRecord>(c => c.Alpha3 == "URY" && c.NumericCode == "858" && c.EnglishName == "Uruguay" && c.Version == 1);
        (await context.GeoPlaces.AsNoTracking().SingleAsync(p => p.Id == country)).Should().Match<GeoPlaceRecord>(p => p.CountryPlaceId == country && p.LevelOrder == 0 && p.Depth == 0);
        (await context.GeoPlaces.AsNoTracking().SingleAsync(p => p.Id == port)).Path.Should().Be("UY/UYMVD");
        (await repository.GetNextLevelAsync((await repository.GetParentAsync(country, CancellationToken.None))!, CancellationToken.None)).HasLadder.Should().BeFalse();
        (await repository.GetSiblingsAsync(country, "  PUNTA del éste ", CancellationToken.None)).Should().BeEquivalentTo(new SiblingFacts(true, ["PUNTA-DEL-ESTE"]));
        (await MessagesAsync(locality)).Should().ContainSingle().Which.Payload.Should().Contain("\"Locality\"").And.Contain("\"codes\":[]");
    }
}

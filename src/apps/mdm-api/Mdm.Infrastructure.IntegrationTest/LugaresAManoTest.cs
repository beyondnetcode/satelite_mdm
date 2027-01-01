using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Places;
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
        var country = await CountryAsync("US");
        var port = await RegisterAsync(parent => GeoPlace.RegisterPort(Port("USMIA"), parent), country);

        (await DeactivateAsync(country)).Should().Be("geo.place.has_children");
        (await DeactivateAsync(port)).Should().BeNull();
        (await DeactivateAsync(country)).Should().BeNull();

        await using var context = Fixture.CreateContext();
        (await context.Countries.AsNoTracking().SingleAsync(c => c.Id == country)).StatusId.Should().Be((byte)PlaceStatus.Inactive.Id);
        var read = (await new ReferenceReadStore(context).GetCountryAsync("US", new DateOnly(2026, 6, 15), CancellationToken.None))!;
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
}

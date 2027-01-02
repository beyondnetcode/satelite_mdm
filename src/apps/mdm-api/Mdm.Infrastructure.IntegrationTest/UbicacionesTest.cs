using Doukast.Tenancy.Projection;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Locations.Abstractions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Ubicaciones contra SQL Server real: restricciones, carrera de identificadores y borrado del tenant (ADR-MDM-003).</summary>
[Collection(MsSqlCollection.Name)]
public sealed class UbicacionesTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly Guid Tenant = Guid.Parse("a1a1a1a1-0000-0000-0000-00000000000a");
    private static readonly DateTimeOffset Reset = new(2026, 12, 24, 10, 0, 0, TimeSpan.Zero);

    private static readonly LocationData Yard = new("Patio", "CONTAINER_YARD", "PE")
    {
        Lines = new AddressLines("Av. Gambetta 1") { LocalityText = "Callao", PostalCode = "07001", Reference = "Puerta 1" },
        Validity = new Validity(Today, null),
    };

    private async Task<Location> AddAsync(MdmDbContext context, string suffix, Guid? parent = null)
    {
        var repository = new LocationRepository(context);
        var facts = new LocationFacts { ParentChain = parent is { } id ? await repository.ChainOfAsync(id) : [] };
        var location = Location.Register(
            Code.Create(Unique + suffix), Yard with { ParentLocationId = parent }, new LocationOperation(Actor, Today, await repository.GetCatalogsAsync(), facts)).Value;
        await repository.AddAsync(location);
        await context.SaveChangesAsync();
        return location;
    }

    private static async Task<Party> AddPartyWithSiteAsync(MdmDbContext context, (string Code, string Identifier) party, Guid location)
    {
        var repository = new PartyRepository(context);
        var operation = new PartyOperation(Actor, Today, await repository.GetCatalogsAsync(), new PartyFacts { Location = await repository.FindLocationAsync(location, Today) });
        var identifier = new NewIdentifier(new IdentifierKey("PE", "PE-PARTIDA", party.Identifier), Today) { IsPrimary = true };
        var created = Party.Register(new NewParty(PartyType.ORGANIZATION, Code.Create(party.Code), new PartyNames("Socio", null), identifier, []), operation).Value;
        created.OpenEstablishment(Code.Create("S1"), new EstablishmentData("BRANCH", "Sede", null) { LocationId = location }, operation).IsSuccess.Should().BeTrue();
        await repository.AddAsync(created);
        await context.SaveChangesAsync();
        return created;
    }

    [Fact]
    public async Task Empezar_de_cero_borra_las_anteriores_sin_perder_datos_de_lo_cargado_despues()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Tenant);
        await using var transaction = await context.Database.BeginTransactionAsync();
        await context.Locations.ExecuteUpdateAsync(s => s.SetProperty(l => l.CreatedAt, Reset.AddDays(1)));
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, Reset.AddDays(1)));
        var old = await AddAsync(context, "V");
        var inside = await AddAsync(context, "N", old.LocationId);
        var party = await AddPartyWithSiteAsync(context, (Unique + "P", "98765432"), old.LocationId);
        await context.Locations.Where(l => l.Id != old.LocationId).ExecuteUpdateAsync(s => s.SetProperty(l => l.CreatedAt, Reset.AddDays(1)));
        await context.Locations.Where(l => l.Id == old.LocationId).ExecuteUpdateAsync(s => s.SetProperty(l => l.CreatedAt, Reset));
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, Reset.AddDays(1)));
        context.LocationIdentifiers.Add(new LocationIdentifierRecord { Id = Guid.NewGuid(), TenantId = Tenant, LocationId = old.LocationId, Scheme = "INTERNAL", Value = Unique, ValidFrom = Today });
        await context.SaveChangesAsync();
        context.ChangeTracker.Clear();

        await ProcesoDeBorrado.EraseAsync(context, new TenantErasure(Tenant, Reset));

        var locations = new LocationRepository(context);
        (await locations.GetAsync(old.LocationId)).Should().BeNull();
        (await locations.GetAsync(inside.LocationId)).Should().Match<Location>(l => l.Data.ParentLocationId == null && l.Version == 2);
        var kept = (await new PartyRepository(context).GetAsync(party.PartyId))!;
        kept.Version.Should().Be(party.Version + 1);
        kept.Establishments.Single().Data.Should().Match<EstablishmentData>(d => d.LocationId == null && d.Address == Yard.Address);

        context.ChangeTracker.Clear();
        await ProcesoDeBorrado.EraseAsync(context, new TenantErasure(Tenant, null));
        (await context.Locations.CountAsync()).Should().Be(0);
        (await context.LocationIdentifiers.CountAsync()).Should().Be(0);
        // La base es de toda la colección: lo borrado aquí no se confirma.
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Muchas_vecinas_en_el_mismo_punto_no_ocultan_la_que_mas_se_parece()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Tenant);
        await using var transaction = await context.Database.BeginTransactionAsync();
        var (south, west) = (-16.5m, -72.5m);
        async Task<Guid> AtAsync(string code, string name, decimal north)
        {
            var id = (await AddAsync(context, code)).LocationId;
            await context.Locations.Where(l => l.Id == id).ExecuteUpdateAsync(s => s
                .SetProperty(l => l.Name, name).SetProperty(l => l.AddressLine1, name)
                .SetProperty(l => l.Latitude, south + north).SetProperty(l => l.Longitude, west).SetProperty(l => l.PointPrecisionId, (byte)2)
                .SetProperty(l => l.PointSourceId, (byte)1).SetProperty(l => l.PointCapturedAt, Reset));
            return id;
        }

        // Más vecinas que el límite, con códigos anteriores al de las tres que importan.
        for (var i = 0; i < LocationLikeness.MaxCandidates + 2; i++)
        {
            await AtAsync($"A{i:00}", $"Vecina {i} {Unique}", 0.0005m);
        }

        var same = await AtAsync("X", "Almacén " + Unique, 0.0005m);
        var nearest = await AtAsync("Y", "Otra " + Unique, 0);
        var far = await AtAsync("Z", "Almacén " + Unique, 1);
        context.ChangeTracker.Clear();
        var store = new LocationReadStore(context);
        var here = new LocationLikeness("PE") { Latitude = south, Longitude = west };

        var (byAll, moreByAll) = await store.FindSimilarAsync(here with { Name = "almacen " + Unique, Line1 = "almacen " + Unique }, Today, CancellationToken.None);
        moreByAll.Should().BeTrue("hay más vecinas que el límite");
        byAll.Should().HaveCount(LocationLikeness.MaxCandidates);
        byAll.Take(3).Select(c => c.Location.Id).Should().Equal(same, far, nearest);
        string.Join(',', byAll[0].MatchedBy).Should().Be("NAME,ADDRESS,POINT");
        string.Join(',', byAll[1].MatchedBy).Should().Be("NAME,ADDRESS");

        var (byPoint, _) = await store.FindSimilarAsync(here, Today, CancellationToken.None);
        byPoint.Should().HaveCount(LocationLikeness.MaxCandidates);
        string[] expected = [Unique + "Y", .. Enumerable.Range(0, 9).Select(i => $"{Unique}A{i:00}")];
        byPoint.Select(c => c.Location.Code).Should().Equal(expected);

        // De las catorce del punto quedan diez, justo el límite: no hay más.
        string[] removed = [Unique + "X", Unique + "Y", Unique + "A00", Unique + "A01"];
        await context.Locations.Where(l => removed.Contains(l.Code)).ExecuteDeleteAsync();
        var exact = await store.FindSimilarAsync(here, Today, CancellationToken.None);
        exact.Items.Should().HaveCount(LocationLikeness.MaxCandidates);
        exact.HasMore.Should().BeFalse();
    }

    [Fact]
    public async Task Al_borrar_la_ubicacion_la_sede_que_se_conserva_hereda_desde_cuando_esta_en_su_lugar()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Tenant);
        await using var transaction = await context.Database.BeginTransactionAsync();
        var place = await context.GeoPlaces.OrderBy(p => p.Id).Select(p => p.Id).FirstAsync();
        var (placed, free, old) = (await AddAsync(context, "G"), await AddAsync(context, "H"), await AddAsync(context, "I"));
        var (one, two) = (await AddPartyWithSiteAsync(context, (Unique + "G", "98765433"), placed.LocationId), await AddPartyWithSiteAsync(context, (Unique + "H", "98765434"), free.LocationId));
        var three = await AddPartyWithSiteAsync(context, (Unique + "I", "98765435"), old.LocationId);
        await context.Locations.ExecuteUpdateAsync(s => s.SetProperty(l => l.CreatedAt, Reset));
        await context.Locations.Where(l => l.Id == placed.LocationId).ExecuteUpdateAsync(s => s.SetProperty(l => l.PlacedAt, Reset.AddHours(1)));
        await context.Locations.Where(l => l.Id == placed.LocationId || l.Id == old.LocationId).ExecuteUpdateAsync(s => s
            .SetProperty(l => l.GeoPlaceId, place).SetProperty(l => l.LocalityText, (string?)null).SetProperty(l => l.AdministrativeAreaText, (string?)null));
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, Reset.AddDays(1)));
        context.ChangeTracker.Clear();

        await ProcesoDeBorrado.EraseAsync(context, new TenantErasure(Tenant, Reset));

        var sites = await context.Establishments.AsNoTracking().Where(e => e.PartyId == one.PartyId || e.PartyId == two.PartyId || e.PartyId == three.PartyId).ToDictionaryAsync(e => e.PartyId);
        sites[one.PartyId].Should().Match<EstablishmentRecord>(e => e.GeoPlaceId == place && e.PlacedAt == Reset.AddHours(1));
        sites[three.PartyId].Should().Match<EstablishmentRecord>(e => e.GeoPlaceId == place && e.PlacedAt == Reset, "sin esa fecha vale cuándo se creó la ubicación");
        sites[two.PartyId].Should().Match<EstablishmentRecord>(e => e.GeoPlaceId == null && e.PlacedAt == null);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task La_base_impide_dos_identificadores_abiertos_iguales_y_un_punto_a_medias()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Tenant);
        await using var transaction = await context.Database.BeginTransactionAsync();
        var (a, b) = (await AddAsync(context, "A"), await AddAsync(context, "B"));
        LocationIdentifierRecord Same(Guid location) =>
            new() { Id = Guid.NewGuid(), TenantId = Tenant, LocationId = location, Scheme = "INTERNAL", Value = Unique, ValidFrom = Today };

        context.LocationIdentifiers.AddRange(Same(a.LocationId), Same(b.LocationId));
        var save = () => context.SaveChangesAsync();
        (await save.Should().ThrowAsync<DbUpdateException>()).WithInnerException<SqlException>().WithMessage("*UX_LocationIdentifiers_TenantId_Key*");

        context.ChangeTracker.Clear();
        var half = () => context.Locations.Where(l => l.Id == a.LocationId).ExecuteUpdateAsync(s => s.SetProperty(l => l.Latitude, 1m));
        (await half.Should().ThrowAsync<SqlException>()).WithMessage("*CK_Locations_Point*");

        // Un punto geocodificado sin fuente, uno a mano con ella y uno de una fuente que no existe.
        foreach (var (source, code, constraint) in new (byte, string?, string)[] { (4, null, "CK_Locations_Point"), (1, "AMAZON_LOCATION", "CK_Locations_Point"), (4, "NADIE", "FK_Locations_PointSourceCode") })
        {
            var unsourced = () => context.Locations.Where(l => l.Id == b.LocationId).ExecuteUpdateAsync(s => s
                .SetProperty(l => l.Latitude, -12m).SetProperty(l => l.Longitude, -77m).SetProperty(l => l.PointPrecisionId, (byte)2)
                .SetProperty(l => l.PointCapturedAt, Reset).SetProperty(l => l.PointSourceId, source).SetProperty(l => l.PointSourceCode, code));
            (await unsourced.Should().ThrowAsync<SqlException>()).WithMessage($"*{constraint}*");
        }
    }
}

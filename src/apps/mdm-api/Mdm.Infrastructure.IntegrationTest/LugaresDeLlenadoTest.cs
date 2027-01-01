using System.Globalization;
using System.Security.Cryptography;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Parties.Abstractions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Los lugares de llenado de las sedes, con sus zonas, contra SQL Server real (D-118).</summary>
[Collection(MsSqlCollection.Name)]
public sealed class LugaresDeLlenadoTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateOnly Today = new(2026, 6, 15);

    private readonly Guid _tenant = MsSqlContainerFixture.ProjectedTenants[0];

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    /// <summary>Lo que siembra una prueba.</summary>
    internal sealed record Seeded(Guid Party, Guid Establishment, Guid Site, Guid Location)
    {
        public long Version { get; init; }
    }

    /// <summary>Un socio con una sede y, en ella, un lugar con una zona y una ubicación: la que se da, o una nueva.</summary>
#pragma warning disable S107 // La base, el tenant, el prefijo y la ubicación ya guardada, si se reutiliza.
    internal static async Task<Seeded> SeedAsync(MsSqlContainerFixture fixture, Guid tenant, string code, Guid? existing = null)
#pragma warning restore S107
    {
        await using var context = fixture.CreateContext(tenant);
        var location = existing ?? await AddLocationAsync(context, code + "L");
        var repository = new PartyRepository(context);
        var facts = new PartyFacts { Location = await repository.FindLocationAsync(location, Today, Ct) };
        var operation = new PartyOperation(Actor, Today, await repository.GetCatalogsAsync(Ct), facts);
        var number = RandomNumberGenerator.GetInt32(100_000_000).ToString("D8", CultureInfo.InvariantCulture);
        var party = Party.Register(
            new NewParty(PartyType.ORGANIZATION, Code.Create(code), new PartyNames("Socio " + code, null), new NewIdentifier(new IdentifierKey("PE", "PE-PARTIDA", number), Today) { IsPrimary = true }, []),
            operation).Value;
        var establishment = party.OpenEstablishment(Code.Create("S1"), new EstablishmentData("BRANCH", "Sede", new PostalAddress("Av. Uno 1", "PE")), operation).Value;
        var data = new FillingSiteData("FIELD", "Fundo", new Validity(Today, null))
        {
            Point = new FillingPoint(-12.056123m, -77.134567m, 250), LocationId = location, MaxSimultaneousContainers = 4, AcceptsReefer = true, ScheduleNotes = "De día",
        };
        var site = party.OpenFillingSite(new NewFillingSite(establishment, Code.Create(code + "F"), data), operation);
        site.IsSuccess.Should().BeTrue(site.IsFailure ? site.Error : string.Empty);
        party.AddFillingZone(site.Value, (FillingZoneCode.Create("A"), new FillingZoneData("Andén") { MaxSimultaneousContainers = 2 }), operation).IsSuccess.Should().BeTrue();
        await repository.AddAsync(party, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        return new Seeded(party.PartyId, establishment, site.Value, location) { Version = party.Version };
    }

    private static async Task<Guid> AddLocationAsync(MdmDbContext context, string code)
    {
        var repository = new LocationRepository(context);
        var data = new LocationData("Patio", "CONTAINER_YARD", "PE") { Lines = new AddressLines("Av. Gambetta 1") { LocalityText = "Callao" }, Validity = new Validity(Today, null) };
        var location = Location.Register(Code.Create(code), data, new LocationOperation(Actor, Today, await repository.GetCatalogsAsync(Ct), new LocationFacts())).Value;
        await repository.AddAsync(location, Ct);
        await context.SaveChangesAsync(Ct);
        return location.LocationId;
    }

    [Fact]
    public async Task La_migracion_carga_los_cuatro_tipos()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Guid.Empty);

        (await new PartyReadStore(context).ListFillingSiteKindsAsync(Ct)).Select(k => (k.Code, k.IsActive))
            .Should().Equal(("FIELD", true), ("OTHER", true), ("PACKING_PLANT", true), ("WAREHOUSE", true));
        (await new PartyRepository(context).GetCatalogsAsync(Ct)).FillingSiteKinds.Should().HaveCount(4);
    }

    [Fact]
    public async Task Un_lugar_vuelve_como_se_guardo_y_cerrar_su_sede_lo_cierra()
    {
        RequireSqlServer();
        var seeded = await SeedAsync(Fixture, _tenant, "A" + Unique);
        await using (var context = Fixture.CreateContext(_tenant))
        {
            var repository = new PartyRepository(context);
            var party = (await repository.GetAsync(seeded.Party, Ct))!;
            party.FindFillingSite(seeded.Site).Should().Match<FillingSite>(s =>
                s.Data.Point == new FillingPoint(-12.056123m, -77.134567m, 250) && s.Data.LocationId == seeded.Location && s.Data.AcceptsReefer
                && s.Data.ScheduleNotes == "De día" && s.Audit.CreatedBy == "prueba" && s.Zones.Single().Data.MaxSimultaneousContainers == 2);

            var operation = new PartyOperation(Actor, Today, await repository.GetCatalogsAsync(Ct), new PartyFacts()) { Now = DateTimeOffset.UtcNow };
            party.CloseEstablishment(seeded.Establishment, operation).IsSuccess.Should().BeTrue();
            await repository.UpdateAsync(party, Ct);
            await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        }

        await using var reading = Fixture.CreateContext(_tenant);
        var site = (await new FillingSiteReadStore(reading).FindAsync([seeded.Site], Today, Ct)).Single();
        (site.Status, site.ClosedBy, site.IsCurrent, site.Zones.Single().Status).Should().Be(("Closed", "prueba", false, "Inactive"));
        (await new LocationReadStore(reading).ListUsesAsync(seeded.Location, Ct))!.Single().Should()
            .Match<Mdm.Application.Locations.DTOs.LocationUseDto>(u => u.Kind == "FILLING_SITE" && u.Id == seeded.Site && !u.IsActive);
    }

    [Fact]
    public async Task La_consulta_pagina_por_codigo_y_no_ve_los_de_otro_tenant()
    {
        RequireSqlServer();
        var first = await SeedAsync(Fixture, _tenant, Unique + "A");
        var second = await SeedAsync(Fixture, _tenant, Unique + "B");
        var foreign = await SeedAsync(Fixture, MsSqlContainerFixture.ProjectedTenants[1], Unique + "C");
        await using var context = Fixture.CreateContext(_tenant);
        var store = new FillingSiteReadStore(context);
        var filter = new FillingSiteFilter(Today) { Code = Unique };

        var page = await store.SearchAsync(filter, new FillingSiteWindow(1, null), Ct);
        page.Items.Single().Id.Should().Be(first.Site);
        var rest = await store.SearchAsync(filter, new FillingSiteWindow(1, page.Last), Ct);
        (rest.Items.Single().Id, rest.Last).Should().Be((second.Site, null));
        (await store.SearchAsync(filter with { PartyId = first.Party }, new FillingSiteWindow(5, null), Ct)).Items.Should().BeEmpty("con el socio, el código es exacto");
        (await store.FindAsync([first.Site, foreign.Site], Today, Ct)).Select(s => s.Id).Should().Equal(first.Site);
    }

    /// <summary>La base repite las reglas que no pueden depender de quién escribe.</summary>
    [Fact]
    public async Task La_base_rechaza_lo_que_las_reglas_no_admiten()
    {
        RequireSqlServer();
        var mine = await SeedAsync(Fixture, _tenant, "A" + Unique);
        var sibling = await SeedAsync(Fixture, _tenant, "B" + Unique);
        var foreign = await SeedAsync(Fixture, MsSqlContainerFixture.ProjectedTenants[1], "C" + Unique);

        async Task RejectsAsync(string constraint, Action<FillingSiteRecord> change)
        {
            await using var context = Fixture.CreateContext(_tenant);
            var site = new FillingSiteRecord
            {
                Id = Guid.NewGuid(), TenantId = _tenant, PartyId = mine.Party, EstablishmentId = mine.Establishment, Code = "N1", Name = "N", KindCode = "FIELD",
                StatusId = 1, ValidFrom = Today, CreatedBy = "x", CreatedAt = DateTimeOffset.UtcNow,
            };
            change(site);
            context.FillingSites.Add(site);
            var save = () => context.SaveChangesAsync(Ct);
            (await save.Should().ThrowAsync<DbUpdateException>()).Which.InnerException.Should().BeOfType<SqlException>().Which.Message.Should().Contain(constraint);
        }

        await RejectsAsync("FK_FillingSites_EstablishmentId", s => s.EstablishmentId = sibling.Establishment);
        await RejectsAsync("FK_FillingSites_LocationId", s => s.LocationId = foreign.Location);
        await RejectsAsync("FK_FillingSites_KindCode", s => s.KindCode = "NONE");
        await RejectsAsync("UX_FillingSites_PartyId_Code", s => s.Code = "A" + Unique + "F");
        await RejectsAsync("CK_FillingSites_Point", s => s.Latitude = 1);
        await RejectsAsync("CK_FillingSites_Closure", s => s.StatusId = 3);
        await RejectsAsync("CK_FillingSites_Capacity", s => s.MaxSimultaneousContainers = 100);
    }
}

using FluentAssertions;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Successions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Mdm.Infrastructure.Successions;
using Doukast.Tenancy.Projection;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// La prueba de la etapa 7 de AA-MDM-002, contra SQL Server real: una fusión de distritos lista las direcciones afectadas y no cambia ninguna.
/// Con base propia, porque cambia lugares.
/// </summary>
[Collection(OwnMsSqlCollection.Name)]
public sealed class SucesionesTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly Guid Tenant = Guid.Parse("a1a1a1a1-0000-0000-0000-00000000000a");
    private static readonly Guid Neighbour = Guid.Parse("b3b3b3b3-0000-0000-0000-00000000000b");
    private static readonly DateOnly Past = new(2026, 6, 1);

    [Fact]
    public async Task Una_fusion_de_distritos_lista_las_direcciones_afectadas_y_no_cambia_ninguna()
    {
        RequireSqlServer();
        var (ending, absorbing) = (await PlaceAsync("240102"), await PlaceAsync("240103"));
        var mine = await RegisterLocationAsync(Tenant, "A", ending);
        await RegisterLocationAsync(Tenant, "B", absorbing);
        await RegisterLocationAsync(Neighbour, "C", ending);
        var before = await SnapshotAsync();

        var id = await ApproveAsync(await ProposeAsync(SuccessionType.Merge, Ends(ending), Continues(absorbing)));

        await using (var context = Fixture.CreateContext(Tenant))
        {
            var store = new SuccessionReadStore(context, new(TimeProvider.System));
            var affected = (await store.ListAffectedAsync((id, null), new StoreSlice<AddressPosition>(null, 50), CancellationToken.None)).Items.Should().ContainSingle().Subject;
            affected.Should().Match<AffectedAddressDto>(a => a.LocationId == mine && a.CurrentPlaceId == ending && a.ReviewStatus == "Pending" && a.Version == 1);
            affected.CandidatePlaceIds.Should().Equal(absorbing);
            (await store.CountAffectedAsync(id, CancellationToken.None)).Should().Be((1, 1), "la del otro tenant solo se cuenta");
        }

        await ApplyAllAsync();

        (await SnapshotAsync()).Should().Equal(before, "ni aprobar ni aplicar tocan una dirección");
        await using var after = Fixture.CreateContext(Tenant);
        var place = (await new PlaceReadStore(after).GetAsync(new PlaceLookup(ending, Today, Full: true), CancellationToken.None))!;
        place.Node.Self.Status.Should().Be("Historical");
        place.ValidTo.Should().Be(Past.AddDays(-1));
        place.Successors.Should().ContainSingle(s => s.Id == absorbing);
        place.Successions.Should().ContainSingle(s => s.SuccessionId == id && s.Status == "Applied" && s.Role == "Predecessor");
        (await new PlaceReadStore(after).GetAsync(new PlaceLookup(ending, Past.AddDays(-1), Full: false), CancellationToken.None))!.Node.Self.Status.Should().Be("Active", "ese día aún existía");
        var message = await after.OutboxMessages.IgnoreQueryFilters().Where(m => m.Key == ending.ToString()).OrderByDescending(m => m.Position).FirstAsync();
        message.Payload.Should().Contain("\"Historical\"").And.Contain(absorbing.ToString());

        // El dueño decide, una sola vez, y la dirección sigue igual hasta que la cambie en su ficha.
        await ReviewAsync(id, mine, absorbing);
        var twice = () => ReviewAsync(id, mine, absorbing);
        await twice.Should().ThrowAsync<DuplicateKeyConflictException>();
        (await SnapshotAsync()).Should().Equal(before);
        var reads = new SuccessionReadStore(after, new(TimeProvider.System));
        (await reads.FindAffectedAsync(id, mine, CancellationToken.None)).Should().Match<AffectedAddressDto>(a => a.ReviewStatus == "Reassigned" && a.TargetPlaceId == absorbing && a.Version == 2);
        (await reads.ListAffectedAsync((id, AddressReviewStatus.Pending), new StoreSlice<AddressPosition>(null, 50), CancellationToken.None)).Items.Should().BeEmpty();
        (await reads.ListAffectedAsync((id, AddressReviewStatus.Reassigned), new StoreSlice<AddressPosition>(null, 50), CancellationToken.None)).Items.Should().ContainSingle();
        await using (var other = Fixture.CreateContext(Neighbour))
        {
            (await other.SuccessionAddressReviews.CountAsync()).Should().Be(0);
            (await new SuccessionReadStore(other, new(TimeProvider.System)).FindAffectedAsync(id, mine, CancellationToken.None)).Should().BeNull();
        }

        // Corregida la dirección, deja de estar pendiente; borrados los datos del tenant, tampoco queda su decisión.
        await after.Locations.Where(l => l.Id == mine).ExecuteUpdateAsync(s => s.SetProperty(l => l.GeoPlaceId, absorbing));
        (await reads.CountAffectedAsync(id, CancellationToken.None)).Should().Be((0, 1));
        await new SqlServerTenantDataEraser(after).EraseAsync(new TenantErasure(Tenant, null), CancellationToken.None);
        (await after.SuccessionAddressReviews.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Una_sede_puesta_en_el_lugar_despues_de_que_cambiara_no_esta_afectada()
    {
        RequireSqlServer();
        var (divided, other) = (await PlaceAsync("240104"), await PlaceAsync("240105"));
        var (before, moved) = (await OpenSiteAsync("76800001", divided), await OpenSiteAsync("76800002", other));
        var id = await ApproveAsync(await ProposeAsync(SuccessionType.Split, Continues(divided), new SuccessionParticipant(Guid.NewGuid(), other, ParticipantRole.Successor)));
        await ApplyAllAsync();
        var after = await OpenSiteAsync("76800003", divided);
        (await AffectedAsync(id)).Should().Equal(before);

        // Guardar otra cosa no mueve la fecha; cambiar de lugar, sí. Y sin fecha, como en lo guardado antes de tenerla, cuenta.
        await ChangeSiteAsync(before, divided, "Otro nombre");
        await ChangeSiteAsync(moved, divided, "Trasladada");
        (await AffectedAsync(id)).Should().Equal(before);
        await using var context = Fixture.CreateContext(Tenant);
        await context.Establishments.Where(e => e.Id == after).ExecuteUpdateAsync(s => s.SetProperty(e => e.PlacedAt, (DateTimeOffset?)null));
        (await AffectedAsync(id)).Should().BeEquivalentTo([before, after]);
        await new SqlServerTenantDataEraser(context).EraseAsync(new TenantErasure(Tenant, null), CancellationToken.None);
    }

    [Fact]
    public async Task Una_sede_guardada_justo_despues_de_que_su_lugar_dejara_de_existir_si_esta_afectada()
    {
        RequireSqlServer();
        var (ending, absorbing) = (await PlaceAsync("240202"), await PlaceAsync("240203"));
        var id = await ApproveAsync(await ProposeAsync(SuccessionType.Merge, Ends(ending), Continues(absorbing)));
        await ApplyAllAsync();

        // Se validó cuando el lugar aún estaba activo y se guarda cuando ya no lo está.
        var late = await OpenSiteAsync("76800004", ending);

        (await AffectedAsync(id)).Should().Equal(late);
        await using var context = Fixture.CreateContext(Tenant);
        (await context.Establishments.Where(e => e.Id == late).Select(e => e.PlacedAt).SingleAsync()).Should().NotBeNull();
        await new SqlServerTenantDataEraser(context).EraseAsync(new TenantErasure(Tenant, null), CancellationToken.None);
    }

    [Fact]
    public async Task Una_ubicacion_puesta_en_el_lugar_despues_de_que_cambiara_no_esta_afectada_aunque_ya_existiera()
    {
        RequireSqlServer();
        var (divided, other) = (await PlaceAsync("250102"), await PlaceAsync("250103"));
        var (before, moved) = (await OpenLocationAsync("P", divided), await OpenLocationAsync("Q", other));
        var id = await ApproveAsync(await ProposeAsync(SuccessionType.Split, Continues(divided), new SuccessionParticipant(Guid.NewGuid(), other, ParticipantRole.Successor)));
        await ApplyAllAsync();

        await MoveLocationAsync(before, divided, "Otro nombre");
        await MoveLocationAsync(moved, divided, "Trasladada");
        (await AffectedLocationsAsync(id)).Should().Equal(before);

        // Sin fecha, como en lo guardado antes de tenerla, vale cuándo se creó.
        await using var context = Fixture.CreateContext(Tenant);
        await context.Locations.Where(l => l.Id == moved).ExecuteUpdateAsync(s => s.SetProperty(l => l.PlacedAt, (DateTimeOffset?)null));
        (await AffectedLocationsAsync(id)).Should().BeEquivalentTo([before, moved]);
        await new SqlServerTenantDataEraser(context).EraseAsync(new TenantErasure(Tenant, null), CancellationToken.None);
    }

    private async Task<IEnumerable<Guid>> AffectedLocationsAsync(Guid succession)
    {
        await using var context = Fixture.CreateContext(Tenant);
        var page = await new SuccessionReadStore(context, new(TimeProvider.System)).ListAffectedAsync((succession, null), new StoreSlice<AddressPosition>(null, 50), CancellationToken.None);
        return page.Items.Select(a => a.LocationId!.Value);
    }

    private static LocationData PatioAt(Guid place, string name) => new(name, "CONTAINER_YARD", "PE") { GeoPlaceId = place, Lines = new AddressLines("Av. 1"), Validity = new Validity(Past, null) };

    private async Task<Guid> OpenLocationAsync(string suffix, Guid place)
    {
        await using var context = Fixture.CreateContext(Tenant);
        var repository = new LocationRepository(context);
        var operation = new LocationOperation(Actor, Today, await repository.GetCatalogsAsync(), new LocationFacts { Address = Placed.Address });
        var location = Location.Register(Code.Create(Unique + suffix), PatioAt(place, "Patio"), operation).Value;
        await repository.AddAsync(location);
        await context.SaveChangesAsync();
        return location.LocationId;
    }

    private async Task MoveLocationAsync(Guid id, Guid place, string name)
    {
        await using var context = Fixture.CreateContext(Tenant);
        var repository = new LocationRepository(context);
        var location = (await repository.GetAsync(id))!;
        var operation = new LocationOperation(Actor, Today, await repository.GetCatalogsAsync(), new LocationFacts { Address = Placed.Address });
        location.Change(PatioAt(place, name), operation).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(location);
        await context.SaveChangesAsync();
    }

    private async Task<IEnumerable<Guid>> AffectedAsync(Guid succession)
    {
        await using var context = Fixture.CreateContext(Tenant);
        var page = await new SuccessionReadStore(context, new(TimeProvider.System)).ListAffectedAsync((succession, null), new StoreSlice<AddressPosition>(null, 50), CancellationToken.None);
        return page.Items.Select(a => a.EstablishmentId!.Value);
    }

    private static readonly PartyFacts Placed = new() { Address = new AddressFacts { HasLadder = true, Place = new AddressPlace("PE", IsActive: true, IsAddressLevel: true) } };

    private static EstablishmentData SiteAt(Guid place, string name) => new("BRANCH", name, new PostalAddress("Calle 1", "PE") { GeoPlaceId = place });

    private async Task<Guid> OpenSiteAsync(string number, Guid place)
    {
        await using var context = Fixture.CreateContext(Tenant);
        var repository = new PartyRepository(context);
        var operation = new PartyOperation(Actor, Today, await repository.GetCatalogsAsync(), Placed);
        var identifier = new NewIdentifier(new IdentifierKey("PE", "PE-PARTIDA", number), Today) { IsPrimary = true };
        var party = Party.Register(new NewParty(PartyType.ORGANIZATION, Code.Create(Unique + number), new PartyNames("Socio", null), identifier, []), operation).Value;
        party.OpenEstablishment(Code.Create("S1"), SiteAt(place, "Sede"), operation).IsSuccess.Should().BeTrue();
        await repository.AddAsync(party);
        await context.SaveChangesAsync();
        return party.Establishments.Single().Id;
    }

    private async Task ChangeSiteAsync(Guid site, Guid place, string name)
    {
        await using var context = Fixture.CreateContext(Tenant);
        var repository = new PartyRepository(context);
        var owner = await context.Establishments.AsNoTracking().Where(e => e.Id == site).Select(e => e.PartyId).SingleAsync();
        var party = (await repository.GetAsync(owner))!;
        var operation = new PartyOperation(Actor, Today, await repository.GetCatalogsAsync(), Placed);
        party.ChangeEstablishment(site, SiteAt(place, name), operation).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(party);
        await context.SaveChangesAsync();
    }

    [Fact]
    public async Task La_ley_cambia_el_nombre_el_codigo_y_la_provincia_desde_su_fecha()
    {
        RequireSqlServer();
        var district = await PlaceAsync("240302");
        var province = await PlaceAsync("2402");

        await ApproveAsync(await ProposeAsync(SuccessionType.Rename, Subject(district) with { NewOfficialName = "Nuevo Nombre" }));
        await ApplyAllAsync();
        await ApproveAsync(await ProposeAsync(SuccessionType.Recoding, Subject(district) with { NewCode = new SuccessionCode("UBIGEO-INEI", "240399") }));
        await ApplyAllAsync();
        await ApproveAsync(await ProposeAsync(SuccessionType.Reassignment, Subject(district) with { NewParentId = province }));
        await ApplyAllAsync();

        await using var context = Fixture.CreateContext();
        var store = new PlaceReadStore(context);
        var today = (await store.GetAsync(new PlaceLookup(district, Today, Full: true), CancellationToken.None))!;
        today.Node.Self.OfficialName.Should().Be("Nuevo Nombre");
        today.Node.Self.CanonicalCode!.Value.Should().Be("240399");
        today.Node.ParentId.Should().Be(province);
        today.Node.Path.Should().Be("PE/24/2402/240302", "la ruta no cambia con el código");
        today.Node.Version.Should().Be(4);
        today.Names.Should().Contain(n => n.Kind == "Historical" && n.ValidTo == Past.AddDays(-1));

        var then = (await store.GetAsync(new PlaceLookup(district, Past.AddDays(-1), Full: false), CancellationToken.None))!;
        then.Node.Self.OfficialName.Should().NotBe("Nuevo Nombre");
        then.Node.Self.CanonicalCode!.Value.Should().Be("240302");
        (await store.FindByCodeAsync(new CodeLookup("240302", null, Past.AddDays(-1)), CancellationToken.None)).Should().ContainSingle(m => m.PlaceId == district);
    }

    [Fact]
    public async Task Antes_de_cambiar_de_provincia_un_distrito_cuelga_de_la_de_entonces()
    {
        RequireSqlServer();
        var district = await PlaceAsync("220202");
        var (first, second, third) = (await PlaceAsync("2202"), await PlaceAsync("2203"), await PlaceAsync("2204"));
        var (before, between) = (Past.AddDays(-1), Past.AddDays(29));
        var children = await CountChildrenAsync(first);
        await ApproveAsync(await ProposeAsync(SuccessionType.Reassignment, Subject(district) with { NewParentId = second }));
        await ApplyAllAsync();
        await ApproveAsync(await ProposeAsync(SuccessionType.Reassignment, Subject(district) with { NewParentId = third }, Past.AddDays(30)));
        await ApplyAllAsync();

        await using var context = Fixture.CreateContext();
        var store = new PlaceReadStore(context);
        foreach (var (day, parent, code) in new[] { (before, first, "2202"), (between, second, "2203"), (Today, third, "2204") })
        {
            var node = (await store.GetAsync(new PlaceLookup(district, day, Full: false), CancellationToken.None))!.Node;
            (node.ParentId, node.Path).Should().Be((parent, $"PE/22/{code}/220202"));
            node.Ancestors.Select(a => a.CanonicalCode!.Value).Should().Equal("PE", "22", code);

            foreach (var province in new[] { first, second, third })
            {
                (await ChildrenAsync(new PlaceFilter(day) { ParentId = province })).Contains(district).Should().Be(province == parent);
            }

            (await ChildrenAsync(new PlaceFilter(day) { PathPrefix = $"PE/22/{code}/" })).Should().Contain(district);
            (await ChildrenAsync(new PlaceFilter(day) { PathPrefix = "PE/22/2202/" })).Contains(district).Should().Be(parent == first);
        }

        (await store.GetAsync(new PlaceLookup(first, before, Full: true), CancellationToken.None))!.ChildCount.Should().Be(children);
        (await store.GetAsync(new PlaceLookup(first, Today, Full: true), CancellationToken.None))!.ChildCount.Should().Be(children - 1);

        async Task<IEnumerable<Guid>> ChildrenAsync(PlaceFilter filter) =>
            (await store.ListAsync(filter with { Statuses = [PlaceStatus.Active] }, new PlaceWindow(200), CancellationToken.None)).Items.Select(i => i.Node.Self.Id);
    }

    [Fact]
    public async Task Lo_que_ya_no_se_puede_aplicar_queda_en_fallo_y_se_reintenta_cuando_una_persona_lo_pide()
    {
        RequireSqlServer();
        var (first, second) = (await PlaceAsync("230102"), await PlaceAsync("230103"));
        var id = await ApproveAsync(await ProposeAsync(SuccessionType.Recoding, Subject(first) with { NewCode = new SuccessionCode("UBIGEO-INEI", "230199") }));

        // Entre aprobar y aplicar, otro lugar recibe ese código.
        await using (var context = Fixture.CreateContext())
        {
            var code = await context.OfficialCodes.SingleAsync(c => c.GeoPlaceId == second);
            context.OfficialCodes.Add(new OfficialCodeRecord
            {
                Id = Guid.NewGuid(), GeoPlaceId = second, SchemeId = code.SchemeId, SourceLicenseId = code.SourceLicenseId, Value = "230199", CreatedBy = "x", CreatedAt = DateTimeOffset.UtcNow, ValidTo = Past,
            });
            await context.SaveChangesAsync();
        }

        await ApplyAllAsync();

        await using var after = Fixture.CreateContext();
        var repository = new SuccessionRepository(after);
        var failed = (await repository.GetAsync(id, CancellationToken.None))!;
        failed.Status.Should().Be(SuccessionStatus.Approved);
        failed.State.Participants.Single().Should().Match<SuccessionParticipant>(p => p.FailureReason == SuccessionErrors.CodeDuplicate && p.FailedAt != null && p.AppliedAt == null);

        await after.OfficialCodes.Where(c => c.Value == "230199").ExecuteDeleteAsync();
        failed.Retry(failed.State.Participants[0].Id).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(failed, CancellationToken.None);
        await after.SaveChangesAsync();
        await ApplyAllAsync();
        (await after.Successions.AsNoTracking().SingleAsync(s => s.Id == id)).StatusId.Should().Be((byte)SuccessionStatus.Applied.Id);
    }

    [Fact]
    public async Task Lo_aprobado_para_otro_dia_espera_y_un_lugar_no_entra_en_dos_a_la_vez()
    {
        RequireSqlServer();
        var place = await PlaceAsync("230104");
        var id = await ProposeAsync(SuccessionType.Rename, Subject(place) with { NewOfficialName = "Futuro" }, new DateOnly(2099, 1, 1));
        await ApproveAsync(id);
        await ApplyAllAsync();

        await using var context = Fixture.CreateContext();
        (await context.GeoPlaces.AsNoTracking().SingleAsync(p => p.Id == place)).OfficialName.Should().NotBe("Futuro");
        var draft = Draft(SuccessionType.Rename, [Subject(place) with { NewOfficialName = "Otro" }], Past);
        Succession.Propose(draft, await new SuccessionRepository(context).DescribeAsync(draft, CancellationToken.None)).Error.Should().Be(SuccessionErrors.PendingReview);

        var store = new SuccessionReadStore(context, new(TimeProvider.System));
        var page = await store.ListAsync(new SuccessionFilter { PlaceId = place }, new StoreSlice<SuccessionPosition>(null, 1), CancellationToken.None);
        page.Items.Should().ContainSingle(s => s.Id == id && s.ParticipantCount == 1 && s.AppliedParticipantCount == 0 && s.AffectedAddressCount == 0);
        (await store.GetAsync(id, CancellationToken.None))!.Participants.Single().Place.CanonicalCode!.Value.Should().Be("230104");
        (await store.ListAsync(
            new SuccessionFilter { Status = SuccessionStatus.Approved, Type = SuccessionType.Rename, EffectiveFrom = new DateOnly(2099, 1, 1), EffectiveTo = new DateOnly(2099, 1, 2) },
            new StoreSlice<SuccessionPosition>(new SuccessionPosition(new DateOnly(2099, 1, 1), id), 1), CancellationToken.None)).Items.Should().BeEmpty("ya se leyó");
    }

    [Fact]
    public async Task La_base_impide_que_decida_quien_propuso()
    {
        RequireSqlServer();
        var id = await ProposeAsync(SuccessionType.Rename, Subject(await PlaceAsync("230105")) with { NewOfficialName = "X" });
        await using var context = Fixture.CreateContext();

        var same = () => context.Successions.Where(s => s.Id == id).ExecuteUpdateAsync(s => s
            .SetProperty(x => x.StatusId, (byte)2).SetProperty(x => x.DecidedAt, DateTimeOffset.UtcNow).SetProperty(x => x.DecidedBy, x => x.ProposedBy));

        (await same.Should().ThrowAsync<SqlException>()).WithMessage("*CK_Successions_DecidedBy*");
    }

    [Fact]
    public async Task Un_nombre_se_corrige_y_otro_se_anade_y_se_vence_sin_perder_ninguno()
    {
        RequireSqlServer();
        var id = await PlaceAsync("230106");
        var extra = new PlaceNameEntry(Guid.NewGuid(), "Otro nombre", "es", PlaceNameKind.Alternative) { SourceCode = PlaceNames.OwnSource, IsPreferred = true };
        await ChangeNamesAsync(id, n => n.Correct("es", "Nombre corregido", Today));
        await ChangeNamesAsync(id, n => n.Add(extra));
        await ChangeNamesAsync(id, n => n.Expire(extra.Id, Today));

        await using var context = Fixture.CreateContext();
        var row = await context.GeoPlaces.AsNoTracking().Include(p => p.Names).SingleAsync(p => p.Id == id);
        (row.OfficialName, row.NormalizedName, row.Version, row.UpdatedBy).Should().Be(("Nombre corregido", "NOMBRE CORREGIDO", 4, "ana"));
        row.Names.Should().HaveCount(3);
        row.Names.Single(n => n.Id == extra.Id).ValidTo.Should().Be(Today);

        // Dos personas que leyeron la misma versión: la segunda no pisa a la primera.
        await using var stale = Fixture.CreateContext();
        var repository = new PlaceNameRepository(stale);
        var names = (await repository.GetAsync(id, CancellationToken.None))!;
        await ChangeNamesAsync(id, n => n.Correct("es", "La primera", Today));
        names.Correct("es", "La segunda", Today);
        await repository.UpdateAsync(names, "ana", CancellationToken.None);
        var save = () => stale.SaveChangesAsync();
        await save.Should().ThrowAsync<DbUpdateConcurrencyException>();
    }

    [Fact]
    public async Task Una_zona_postal_cubre_varios_lugares_y_su_codigo_es_unico_mientras_rige()
    {
        RequireSqlServer();
        var (a, b) = (await PlaceAsync("150122"), await PlaceAsync("150130"));
        var id = await RegisterZoneAsync("15074", a);
        var again = () => RegisterZoneAsync("15074", b);
        (await again.Should().ThrowAsync<DbUpdateException>()).WithInnerException<SqlException>().WithMessage($"*{DuplicateKeyConflictException.PostalZoneCode}*");

        await using var context = Fixture.CreateContext();
        var repository = new PostalZoneRepository(context);
        (await repository.CodeExistsAsync("PE", "15074", CancellationToken.None)).Should().BeTrue();
        var zone = (await repository.GetAsync(id, CancellationToken.None))!;
        zone.ReplacePlaces([b], await repository.GetPlacesAsync([b], CancellationToken.None)).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(zone, "ana", CancellationToken.None);
        await context.SaveChangesAsync();

        var store = new PostalZoneReadStore(context);
        var read = (await store.GetAsync(id, Today, CancellationToken.None))!;
        read.Should().Match<Mdm.Application.Geography.PostalZones.PostalZoneDto>(z => z.CountryCode == "PE" && z.IsCurrent && z.Version == 2 && z.Source.Code == "ORG");
        read.Places.Should().ContainSingle(p => p.Id == b);
        var filter = new Mdm.Application.Geography.PostalZones.PostalZoneFilter(Today) { CountryCode = "PE", CodePrefix = "150", PlaceId = b, CurrentOnly = true };
        (await store.ListAsync(filter, new StoreSlice<PlacePosition>(null, 10), CancellationToken.None)).Items.Should().ContainSingle(z => z.Id == id);
        (await store.ListAsync(filter with { PlaceId = a }, new StoreSlice<PlacePosition>(null, 10), CancellationToken.None)).Items.Should().BeEmpty();
        (await store.ListAsync(filter, new StoreSlice<PlacePosition>(new PlacePosition("15074", id), 10), CancellationToken.None)).Items.Should().BeEmpty();

        context.ChangeTracker.Clear();
        zone = (await repository.GetAsync(id, CancellationToken.None))!;
        zone.Expire(Today).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(zone, "ana", CancellationToken.None);
        await context.SaveChangesAsync();
        (await RegisterZoneAsync("15074", b)).Should().NotBe(id, "vencida la anterior, el código queda libre");
    }

    private static DateOnly Today => Mdm.Application.Common.BusinessClock.PlatformToday(TimeProvider.System);

    private static SuccessionParticipant Ends(Guid place) => new(Guid.NewGuid(), place, ParticipantRole.Predecessor) { Continues = false };

    private static SuccessionParticipant Continues(Guid place) => new(Guid.NewGuid(), place, ParticipantRole.Predecessor) { Continues = true };

    private static SuccessionParticipant Subject(Guid place) => new(Guid.NewGuid(), place, ParticipantRole.Subject);

    private static SuccessionState Draft(SuccessionType type, IReadOnlyList<SuccessionParticipant> participants, DateOnly effectiveOn) =>
        new(Guid.NewGuid(), type, SuccessionStatus.Proposed, 0) { LegalAct = "Ley de prueba", EffectiveOn = effectiveOn, ProposedBy = "ana", ProposedAt = DateTimeOffset.UtcNow, Participants = participants };

    private async Task<int> CountChildrenAsync(Guid parent)
    {
        await using var context = Fixture.CreateContext();
        return await context.GeoPlaces.CountAsync(p => p.ParentId == parent);
    }

    private async Task<Guid> PlaceAsync(string code)
    {
        await using var context = Fixture.CreateContext();
        return await context.OfficialCodes.Where(c => c.Value == code && c.Scheme.Code == "UBIGEO-INEI").Select(c => c.GeoPlaceId).SingleAsync();
    }

    private Task<Guid> ProposeAsync(SuccessionType type, params SuccessionParticipant[] participants) => ProposeAsync(Draft(type, participants, Past));

    private Task<Guid> ProposeAsync(SuccessionType type, SuccessionParticipant participant, DateOnly effectiveOn) => ProposeAsync(Draft(type, [participant], effectiveOn));

    private async Task<Guid> ProposeAsync(SuccessionState draft)
    {
        await using var context = Fixture.CreateContext();
        var repository = new SuccessionRepository(context);
        var proposed = Succession.Propose(draft, await repository.DescribeAsync(draft, CancellationToken.None));
        (proposed.IsFailure ? proposed.Error : null).Should().BeNull();
        await repository.AddAsync(proposed.Value, CancellationToken.None);
        await context.SaveChangesAsync();
        return draft.Id;
    }

    private async Task<Guid> ApproveAsync(Guid id)
    {
        await using var context = Fixture.CreateContext();
        var repository = new SuccessionRepository(context);
        var succession = (await repository.GetAsync(id, CancellationToken.None))!;
        succession.Approve(new SuccessionDecision("bruno", DateTimeOffset.UtcNow, null), await repository.DescribeAsync(succession.State, CancellationToken.None)).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(succession, CancellationToken.None);
        await context.SaveChangesAsync();
        return id;
    }

    /// <summary>Lo mismo que hace el proceso de fondo: sin tenant ni petición.</summary>
    private async Task ApplyAllAsync()
    {
        await using var services = new ServiceCollection()
            .AddDbContext<MdmDbContext>(o => o.UseSqlServer(Fixture.ConnectionString))
            .AddLogging()
            .AddSingleton(TimeProvider.System)
            .AddSingleton<SuccessionProcessor>()
            .BuildServiceProvider();
        var processor = services.GetRequiredService<SuccessionProcessor>();
        while (await processor.ProcessNextAsync(CancellationToken.None))
        {
            // Hasta que no quede ninguno.
        }
    }

    private async Task<Guid> RegisterLocationAsync(Guid tenant, string suffix, Guid place)
    {
        await using var context = Fixture.CreateContext(tenant);
        var repository = new LocationRepository(context);
        var data = new LocationData("Patio", "CONTAINER_YARD", "PE") { Lines = new AddressLines("Av. 1"), Validity = new Validity(Past, null) };
        var location = Location.Register(Code.Create(Unique + suffix), data, new LocationOperation(Actor, Past, await repository.GetCatalogsAsync(), new LocationFacts())).Value;
        await repository.AddAsync(location);
        context.ChangeTracker.Entries<LocationRecord>().Single().Entity.GeoPlaceId = place;
        await context.SaveChangesAsync();
        return location.LocationId;
    }

    /// <summary>Las ubicaciones de todos los tenants, con lo que diría si algo cambió.</summary>
    private async Task<List<(Guid Id, Guid? Place, long Version, string? UpdatedBy)>> SnapshotAsync()
    {
        await using var context = Fixture.CreateContext();
        var rows = await context.Locations.IgnoreQueryFilters().AsNoTracking().OrderBy(l => l.Id).ToListAsync();
        return [.. rows.Select(l => (l.Id, l.GeoPlaceId, l.Version, l.UpdatedBy))];
    }

    private async Task ReviewAsync(Guid succession, Guid owner, Guid target)
    {
        await using var context = Fixture.CreateContext(Tenant);
        await new SuccessionRepository(context).AddReviewAsync(
            new AddressReview(succession, owner, AddressOwnerType.Location, AddressReviewDecision.Reassign) { TargetPlaceId = target, ResolvedAt = DateTimeOffset.UtcNow, ResolvedBy = "dueño" },
            CancellationToken.None);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(TestContext.Current.CancellationToken);
    }

    private async Task ChangeNamesAsync(Guid place, Func<PlaceNames, Mdm.Domain.Kernel.Result> change)
    {
        await using var context = Fixture.CreateContext();
        var repository = new PlaceNameRepository(context);
        var names = (await repository.GetAsync(place, CancellationToken.None))!;
        change(names).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(names, "ana", CancellationToken.None);
        await context.SaveChangesAsync();
    }

    private async Task<Guid> RegisterZoneAsync(string code, Guid place)
    {
        await using var context = Fixture.CreateContext();
        var repository = new PostalZoneRepository(context);
        var zone = PostalZone.Register(
            new PostalZoneState(Guid.NewGuid(), "PE", code, 0) { ValidFrom = Past, SourceCode = "ORG", PlaceIds = [place] },
            await repository.GetPolicyAsync("PE", CancellationToken.None),
            await repository.GetPlacesAsync([place], CancellationToken.None)).Value;
        await repository.AddAsync(zone, "ana", CancellationToken.None);
        await context.SaveChangesAsync();
        return zone.State.Id;
    }
}

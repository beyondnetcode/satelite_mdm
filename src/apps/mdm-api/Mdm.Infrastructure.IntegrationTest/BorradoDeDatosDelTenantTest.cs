using System.Text.Json;
using Doukast.Tenancy.Projection;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// Cuando SSM pide borrar los datos de un tenant, MDM borra sus socios con sus sedes, y nada más: ni lo que
/// el tenant cargó después de pedir empezar de cero, ni otro tenant, ni los datos de la plataforma, ni la auditoría (ADR-0016). Va por el consumidor real y el contenedor de
/// <c>AddInfrastructure</c>, sin tenant de petición: solo falta Kafka. Después trabaja el proceso que borra (D-127); cómo lo hace está en <see cref="BorradoPorLotesTest"/>.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class BorradoDeDatosDelTenantTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateTimeOffset Reset = new(2026, 12, 24, 10, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Before = Reset.AddHours(-1);
    private static readonly DateTimeOffset After = Reset.AddMilliseconds(1);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly Guid _tenant = Guid.NewGuid();
    private readonly Guid _other = Guid.NewGuid();

    /// <summary>Un estado del tenant, tal como lo publica SSM.</summary>
    private sealed record State(Guid Tenant, long Sequence, DateTimeOffset? ResetAt = null, string Status = TenantStatuses.Active);

    /// <summary>Lo que un tenant tiene en MDM, contado sin el filtro global.</summary>
    private sealed record Footprint(int Parties, int Establishments, int Roles, int Audit);

    private sealed class NoTenantContext : ITenantContext
    {
        public Guid? TenantId => null;
    }

    private async Task<(ProjectionOutcome? Outcome, string? Error)> ConsumeAsync(State state, Guid? eventId = null)
    {
        var result = await HandleAsync(state, eventId);
        await using var eraser = new ProcesoDeBorrado(Fixture);
        await eraser.RunAsync(Ct);
        return result;
    }

    /// <summary>Solo el mensaje: el borrado queda pendiente.</summary>
    private async Task<(ProjectionOutcome? Outcome, string? Error)> HandleAsync(State state, Guid? eventId = null)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Mdm"] = Fixture.ConnectionString,
            ["TenantProjection:SystemCode"] = "MDM",
        }).Build();
        await using var provider = new ServiceCollection()
            .AddInfrastructure(configuration)
            .AddScoped<ITenantContext, NoTenantContext>()
            .BuildServiceProvider();
        var options = Options.Create(new TenantProjectionOptions { SystemCode = "MDM", MaxAttempts = 1 });
        using var consumer = new TenantProjectionConsumer<MdmDbContext>(
            provider.GetRequiredService<IServiceScopeFactory>(),
            new TenantProjectionConsumerSettings(options, TimeProvider.System, NullLoggerFactory.Instance));
        var payload = JsonSerializer.Serialize(new
        {
            tenantId = state.Tenant,
            sequence = state.Sequence,
            code = "T" + state.Tenant.ToString("N")[..12].ToUpperInvariant(),
            name = "Tenant " + state.Tenant,
            type = "EXTERNAL",
            status = state.Status,
            entitlements = new[] { "MDM" },
            dataResetAt = state.ResetAt,
        });
        return await consumer.HandleAsync(eventId ?? Guid.NewGuid(), payload, CancellationToken.None);
    }

    /// <summary>Tres socios creados en ese instante, el último cliente del primero; cada uno con una sede, un rol y su asiento.</summary>
    private async Task<Guid> SeedAsync(Guid tenant, string prefix, DateTimeOffset createdAt)
    {
        await using var context = Fixture.CreateContext(tenant);
        var company = await AddPartyAsync(context, prefix + "E");
        await AddPartyAsync(context, prefix + "P");
        await context.SaveChangesAsync(Ct);
        await AddPartyAsync(context, prefix + "C", company.PartyId);
        await context.SaveChangesAsync(Ct);
        await context.Parties.Where(p => p.Code.StartsWith(prefix)).ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, createdAt), Ct);
        return company.PartyId;
    }

    /// <summary>Un solo socio de ese tenant, creado en el instante dado.</summary>
    private async Task<Guid> SeedOneAsync(string code, DateTimeOffset createdAt, Guid? company = null)
    {
        await using var context = Fixture.CreateContext(_tenant);
        var id = (await AddPartyAsync(context, code, company)).PartyId;
        await context.SaveChangesAsync(Ct);
        await context.Parties.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, createdAt), Ct);
        return id;
    }

    private async Task<Footprint> FootprintAsync(Guid tenant)
    {
        await using var context = Fixture.CreateContext(tenant);
        return new Footprint(
            await context.Parties.CountAsync(),
            await context.Establishments.CountAsync(),
            await context.PartyRoles.CountAsync(),
            await context.AuditEntries.CountAsync());
    }

    private async Task<int[]> PlatformAsync()
    {
        await using var context = Fixture.CreateContext(Guid.Empty);
        return
        [
            await context.Currencies.CountAsync(), await context.Countries.CountAsync(),
            await context.CountrySettings.CountAsync(), await context.UnitsOfMeasure.CountAsync(), await context.ServiceCategories.CountAsync(),
            await context.TaxAffectationTypes.CountAsync(), await context.DetractionCodes.CountAsync(), await context.AdditionalDataProfiles.CountAsync(),
            await context.FillingSiteKinds.CountAsync(), await context.BusinessUnits.CountAsync(), await context.RelationshipKinds.CountAsync(), await context.Set<RelationshipKindRoleTypeRecord>().CountAsync(),
        ];
    }

    private async Task<TenantProjection> ProjectionAsync(Guid tenant)
    {
        await using var context = Fixture.CreateContext(tenant);
        return (await new TenantDirectory<MdmDbContext>(context).FindAsync(tenant))!;
    }

    [Fact]
    public async Task Borra_los_socios_de_ese_tenant_con_sus_partes_y_conserva_todo_lo_demas()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await ConsumeAsync(new State(_other, 1));
        await SeedAsync(_tenant, "A" + Unique, Before);
        await SeedAsync(_other, "B" + Unique, Before);
        var before = await FootprintAsync(_tenant);
        var otherBefore = await FootprintAsync(_other);
        var platform = await PlatformAsync();
        before.Should().Be(new Footprint(3, 3, 3, 3));
        platform.Should().OnlyContain(n => n > 0);

        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        (await FootprintAsync(_tenant)).Should().Be(new Footprint(0, 0, 0, before.Audit), "la auditoría es de solo inserción (ADR-0016)");
        (await FootprintAsync(_other)).Should().Be(otherBefore);
        (await PlatformAsync()).Should().Equal(platform);
        var projection = await ProjectionAsync(_tenant);
        projection.DataResetAt.Should().Be(Reset);
        projection.IsOperative.Should().BeTrue("empezar de cero no elimina al tenant");
    }

    /// <summary>D-111: con sus usos, sus tratamientos y su historial. El código queda libre y lo cargado después se conserva.</summary>
    [Fact]
    public async Task Borra_los_servicios_de_ese_tenant_con_todo_lo_suyo_y_conserva_los_posteriores()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await ConsumeAsync(new State(_other, 1));
        await SeedServiceAsync(_tenant, "ANTES", Before);
        await SeedServiceAsync(_tenant, "DESPUES", After);
        await SeedServiceAsync(_other, "ANTES", Before);

        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        (await ServicesAsync(_tenant)).Should().Equal("DESPUES:1:1:3");
        (await ServicesAsync(_other)).Should().Equal("ANTES:1:1:3");
        await SeedServiceAsync(_tenant, "ANTES", After);
    }

    /// <summary>
    /// D-114: la unidad de una empresa borrada sale con ella; la de una posterior se conserva, pero deja de usar el sistema borrado y su empresa
    /// sube de versión. Una relación sale si se borra uno de sus dos extremos.
    /// </summary>
    [Fact]
    public async Task Borra_las_unidades_y_las_relaciones_de_lo_borrado_y_conserva_las_posteriores()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await ConsumeAsync(new State(_other, 1));
        var old = await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "A" + Unique);
        var kept = await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "B" + Unique, old.System);
        var later = await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "C" + Unique);
        var other = await UnidadesYRelacionesTest.SeedAsync(Fixture, _other, "D" + Unique);
        await UnidadesYRelacionesTest.RelateAsync(Fixture, _tenant, (old.Company, kept.Company));
        await UnidadesYRelacionesTest.AnnulledAsync(Fixture, _tenant, (old.Company, kept.Company));
        await UnidadesYRelacionesTest.RelateAsync(Fixture, _tenant, (kept.Company, later.Company));
        await using var context = Fixture.CreateContext(_tenant);
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, p => p.Id == old.Company ? Before : After), Ct);
        await context.ExternalSystems.ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, x => x.Id == old.System ? Before : After), Ct);

        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        (await context.Parties.Select(p => new { p.Id, p.Version }).ToListAsync(Ct)).Should().BeEquivalentTo([new { Id = kept.Company, Version = 3L }, new { Id = later.Company, Version = 2L }]);
        (await context.PartyBusinessUnits.CountAsync(Ct)).Should().Be(2);
        (await context.PartyBusinessUnitSystems.Select(s => s.ExternalSystemId).ToListAsync(Ct)).Should().Equal(later.System);
        (await context.PartyRelationships.Select(r => r.ToPartyId).ToListAsync(Ct)).Should().Equal(later.Company);
        await using var others = Fixture.CreateContext(_other);
        (await others.PartyBusinessUnitSystems.Select(s => s.ExternalSystemId).ToListAsync(Ct)).Should().Equal(other.System);
    }

    /// <summary>D-118: los lugares de un socio borrado salen con sus zonas; el de uno posterior se conserva, pero deja de nombrar la ubicación borrada.</summary>
    [Fact]
    public async Task Borra_los_lugares_de_llenado_de_lo_borrado_y_suelta_los_posteriores_de_su_ubicacion()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await ConsumeAsync(new State(_other, 1));
        var old = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "A" + Unique);
        var kept = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "B" + Unique, old.Location);
        var later = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "C" + Unique);
        var other = await LugaresDeLlenadoTest.SeedAsync(Fixture, _other, "D" + Unique);
        await using var context = Fixture.CreateContext(_tenant);
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, p => p.Id == old.Party ? Before : After), Ct);
        await context.Locations.ExecuteUpdateAsync(s => s.SetProperty(l => l.CreatedAt, l => l.Id == old.Location ? Before : After), Ct);

        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        (await context.FillingSites.Select(s => new { s.Id, s.LocationId }).ToListAsync(Ct))
            .Should().BeEquivalentTo([new { Id = kept.Site, LocationId = (Guid?)null }, new { Id = later.Site, LocationId = (Guid?)later.Location }]);
        (await context.FillingZones.Select(z => z.FillingSiteId).ToListAsync(Ct)).Should().BeEquivalentTo([kept.Site, later.Site]);
        (await context.Parties.Select(p => new { p.Id, p.Version }).ToListAsync(Ct))
            .Should().BeEquivalentTo([new { Id = kept.Party, Version = kept.Version + 1 }, new { Id = later.Party, later.Version }]);
        await using var others = Fixture.CreateContext(_other);
        (await others.FillingSites.Select(s => s.LocationId).ToListAsync(Ct)).Should().Equal(other.Location);

        (await ConsumeAsync(new State(_tenant, 3, Reset, TenantStatuses.Deleted))).Outcome.Should().Be(ProjectionOutcome.Updated);
        (await context.FillingSites.CountAsync(Ct) + await context.FillingZones.CountAsync(Ct)).Should().Be(0);
    }

    /// <summary>D-118: una referencia sale con su objeto o con su sistema; la de un objeto posterior a un sistema posterior se conserva.</summary>
    [Fact]
    public async Task Borra_las_referencias_externas_de_lo_borrado_y_las_de_un_sistema_borrado()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await ConsumeAsync(new State(_other, 1));
        var (oldSystem, newSystem) = ("V" + Unique.Replace('-', '_'), "N" + Unique.Replace('-', '_'));
        var erased = await ReferenciasExternasTest.AddSystemAsync(Fixture, _tenant, oldSystem);
        await ReferenciasExternasTest.AddSystemAsync(Fixture, _tenant, newSystem);
        await ReferenciasExternasTest.AddSystemAsync(Fixture, _other, oldSystem);
        var old = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "A" + Unique);
        var later = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "B" + Unique);
        var other = await LugaresDeLlenadoTest.SeedAsync(Fixture, _other, "C" + Unique);
        await SeedServiceAsync(_tenant, "ANTES", Before);
        await SeedServiceAsync(_tenant, "DESPUES", After);
        await using var context = Fixture.CreateContext(_tenant);
        var services = await context.Services.ToDictionaryAsync(s => s.Code, s => s.Id, Ct);
        Task<Guid> LinkAsync(string key, ExternalObjectKinds kind, Guid id) => ReferenciasExternasTest.LinkAsync(Fixture, _tenant, key, ReferenciasExternasTest.Of(kind, id));
        await LinkAsync(newSystem + ":1", ExternalObjectKinds.Party, old.Party);
        await LinkAsync(newSystem + ":2", ExternalObjectKinds.Establishment, old.Establishment);
        await LinkAsync(newSystem + ":3", ExternalObjectKinds.Service, services["ANTES"]);
        await LinkAsync(oldSystem + ":4", ExternalObjectKinds.Party, later.Party);
        await LinkAsync(oldSystem + ":5", ExternalObjectKinds.Service, services["DESPUES"]);
        var kept = new[] { await LinkAsync(newSystem + ":6", ExternalObjectKinds.Establishment, later.Establishment), await LinkAsync(newSystem + ":7", ExternalObjectKinds.Service, services["DESPUES"]) };
        var others = await ReferenciasExternasTest.LinkAsync(Fixture, _other, oldSystem + ":1", ReferenciasExternasTest.Of(ExternalObjectKinds.Party, other.Party));
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, p => p.Id == old.Party ? Before : After), Ct);
        await context.ExternalSystems.ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, x => x.Id == erased ? Before : After), Ct);

        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        (await context.ExternalReferences.Select(r => r.Id).ToListAsync(Ct)).Should().BeEquivalentTo(kept);
        (await context.Parties.Select(p => p.Version).ToListAsync(Ct)).Should().Equal(later.Version);
        await using var adversary = Fixture.CreateContext(_other);
        (await adversary.ExternalReferences.Select(r => r.Id).ToListAsync(Ct)).Should().Equal(others);

        (await ConsumeAsync(new State(_tenant, 3, Reset, TenantStatuses.Deleted))).Outcome.Should().Be(ProjectionOutcome.Updated);
        (await context.ExternalReferences.CountAsync(Ct)).Should().Be(0);
    }

    /// <summary>D-120: una asociación sale con su servicio o con su empresa; el servicio posterior que se queda sin ella sube de versión.</summary>
    [Fact]
    public async Task Borra_las_asociaciones_de_los_servicios_y_de_las_empresas_borradas()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await ConsumeAsync(new State(_other, 1));
        var old = (await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "A" + Unique)).Company;
        var later = (await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "B" + Unique)).Company;
        var (erased, kept) = (await AsociacionesDeServiciosTest.ServiceAsync(Fixture, _tenant, "ANTES"), await AsociacionesDeServiciosTest.ServiceAsync(Fixture, _tenant, "DESPUES"));
        var other = (await UnidadesYRelacionesTest.SeedAsync(Fixture, _other, "C" + Unique)).Company;
        var others = await AsociacionesDeServiciosTest.ServiceAsync(Fixture, _other, "ANTES");
        foreach (var (service, company) in new[] { (erased, later), (kept, old), (kept, later) })
        {
            (await AsociacionesDeServiciosTest.AssignAsync(Fixture, _tenant, (service, UsageKind.SALE), AsociacionesDeServiciosTest.Depot(company))).IsSuccess.Should().BeTrue();
        }

        (await AsociacionesDeServiciosTest.AssignAsync(Fixture, _other, (others, UsageKind.SALE), AsociacionesDeServiciosTest.Depot(other))).IsSuccess.Should().BeTrue();
        await using var context = Fixture.CreateContext(_tenant);
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, p => p.Id == old ? Before : After), Ct);
        await context.Services.ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, x => x.Id == erased ? Before : After), Ct);
        var version = await context.Services.Where(s => s.Id == kept).Select(s => s.Version).SingleAsync(Ct);

        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        (await context.ServiceUsageAssignments.Select(a => new { a.ServiceId, a.PartyId }).ToListAsync(Ct)).Should().Equal(new { ServiceId = kept, PartyId = later });
        (await context.Services.Select(s => new { s.Id, s.Version }).ToListAsync(Ct)).Should().Equal(new { Id = kept, Version = version + 1 });
        await using var adversary = Fixture.CreateContext(_other);
        (await adversary.ServiceUsageAssignments.CountAsync(Ct)).Should().Be(1);

        // El borrado deja un solo mensaje sin cuerpo; el que sigue llega con su versión nueva y sin la empresa borrada.
        (await ServiceMessagesAsync(context, erased)).Should().ContainSingle().Which.Should().Match<OutboxMessageRecord>(
            m => m.Type == StateEvents.ServiceRemovedType && m.Payload == null && m.TenantId == _tenant);
        var last = (await ServiceMessagesAsync(context, kept))[^1];
        last.Payload.Should().Contain($"\"sequence\":{version + 1}").And.Contain(later.ToString()).And.NotContain(old.ToString());

        (await ConsumeAsync(new State(_tenant, 3, Reset, TenantStatuses.Deleted))).Outcome.Should().Be(ProjectionOutcome.Updated);
        (await context.ServiceUsageAssignments.CountAsync(Ct)).Should().Be(0);
    }

    private static Task<List<OutboxMessageRecord>> ServiceMessagesAsync(MdmDbContext context, Guid service) =>
        context.OutboxMessages.IgnoreQueryFilters().AsNoTracking().Where(m => m.Key == service.ToString()).OrderBy(m => m.Position).ToListAsync(Ct);

    private async Task SeedServiceAsync(Guid tenant, string code, DateTimeOffset createdAt)
    {
        await using var context = Fixture.CreateContext(tenant);
        var service = await ServiciosTest.DraftAsync(context, code);
        await new ServiceRepository(context).AddAsync(service, Ct);
        await context.SaveChangesAsync(Ct);
        await context.Services.Where(s => s.Code == code).ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, createdAt), Ct);
    }

    /// <summary>Código y cuántos usos, tratamientos y asientos tiene cada servicio.</summary>
    private async Task<List<string>> ServicesAsync(Guid tenant)
    {
        await using var context = Fixture.CreateContext(tenant);
        var counts = (await context.ServiceUsages.CountAsync(Ct), await context.ServiceTaxTreatments.CountAsync(Ct), await context.ServiceHistory.CountAsync(Ct));
        return [.. (await context.Services.Select(s => s.Code).ToListAsync(Ct)).Select(c => $"{c}:{counts.Item1}:{counts.Item2}:{counts.Item3}")];
    }

    [Fact]
    public async Task Repetir_el_mensaje_no_borra_lo_que_el_tenant_cargo_despues()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await SeedAsync(_tenant, "R" + Unique, Before);
        var eventId = Guid.NewGuid();
        await ConsumeAsync(new State(_tenant, 2, Reset), eventId);

        // Los mismos códigos vuelven a estar libres: el tenant empieza de cero.
        await SeedAsync(_tenant, "R" + Unique, After);
        var reloaded = await FootprintAsync(_tenant);

        (await ConsumeAsync(new State(_tenant, 2, Reset), eventId)).Outcome.Should().Be(ProjectionOutcome.Duplicate);
        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Stale);
        (await ConsumeAsync(new State(_tenant, 3, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        reloaded.Parties.Should().Be(3);
        (await FootprintAsync(_tenant)).Should().Be(reloaded);
    }

    [Fact]
    public async Task Un_tenant_eliminado_se_queda_sin_datos_y_no_opera()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1, Status: TenantStatuses.Trial));
        await SeedAsync(_tenant, "E" + Unique, Before);
        await SeedAsync(_tenant, "F" + Unique, After);

        await ConsumeAsync(new State(_tenant, 2, Reset, TenantStatuses.Deleted));

        (await FootprintAsync(_tenant)).Parties.Should().Be(0);
        var projection = await ProjectionAsync(_tenant);
        projection.Status.Should().Be(TenantStatuses.Deleted);
        projection.IsOperative.Should().BeFalse();
    }

    private async Task<TenantErasureRecord?> PendingAsync()
    {
        await using var context = Fixture.CreateContext(Guid.Empty);
        return await context.TenantErasures.AsNoTracking().SingleOrDefaultAsync(e => e.TenantId == _tenant, Ct);
    }

    /// <summary>Mientras dura la prueba, esa sentencia sobre una fila del tenant falla.</summary>
    private async Task WithTriggerAsync(string on, Func<Task> run)
    {
        await using var admin = Fixture.CreateContext(Guid.Empty);
#pragma warning disable EF1002 // El único valor es un Guid de la propia prueba, y un DDL no admite parámetros.
        await admin.Database.ExecuteSqlRawAsync(
            $"CREATE TRIGGER [mdm].[TR_Prueba] ON {on} AS IF EXISTS (SELECT 1 FROM {(on.EndsWith("DELETE", StringComparison.Ordinal) ? "deleted" : "inserted")} WHERE [TenantId] = '{_tenant}') THROW 51000, 'Borrado impedido', 1;", Ct);
#pragma warning restore EF1002
        try
        {
            await run();
        }
        finally
        {
            await admin.Database.ExecuteSqlRawAsync("DROP TRIGGER [mdm].[TR_Prueba]", CancellationToken.None);
        }
    }

    [Fact]
    public async Task El_mensaje_guarda_la_proyeccion_y_la_orden_y_repetirlo_no_ordena_otra_vez()
    {
        RequireSqlServer();
        await HandleAsync(new State(_tenant, 1));
        await SeedAsync(_tenant, "M" + Unique, Before);
        var before = await FootprintAsync(_tenant);
        var eventId = Guid.NewGuid();

        (await HandleAsync(new State(_tenant, 2, Reset), eventId)).Outcome.Should().Be(ProjectionOutcome.Updated);
        (await HandleAsync(new State(_tenant, 2, Reset), eventId)).Outcome.Should().Be(ProjectionOutcome.Duplicate);

        (await PendingAsync()).Should().Match<TenantErasureRecord>(e => e.CreatedUntil == Reset && e.Revision == 1);
        (await FootprintAsync(_tenant)).Should().Be(before, "el mensaje solo apunta el borrado");
        await ConsumeAsync(new State(_tenant, 2, Reset), eventId);
        (await PendingAsync()).Should().BeNull();
    }

    [Fact]
    public async Task Si_no_se_puede_apuntar_el_borrado_tampoco_se_guarda_la_proyeccion()
    {
        RequireSqlServer();
        await HandleAsync(new State(_tenant, 1));

        await WithTriggerAsync("[mdm].[TenantErasures] AFTER INSERT", async () =>
        {
            var (outcome, error) = await HandleAsync(new State(_tenant, 2, Reset));

            outcome.Should().BeNull("va a la DLQ");
            error.Should().Contain("Borrado impedido");
        });

        (await PendingAsync()).Should().BeNull();
        (await ProjectionAsync(_tenant)).Should().Match<TenantProjection>(p => p.SourceSequence == 1 && p.DataResetAt == null);
    }

    [Fact]
    public async Task Si_un_lote_falla_no_parte_a_nadie_y_termina_cuando_se_corrige_la_causa()
    {
        RequireSqlServer();
        await HandleAsync(new State(_tenant, 1));
        await SeedAsync(_tenant, "C" + Unique, Before);
        var before = await FootprintAsync(_tenant);
        await HandleAsync(new State(_tenant, 2, Reset));

        // El borrado del socio falla cuando ya salieron sus roles, sus sedes y sus identificadores.
        await WithTriggerAsync("[mdm].[Parties] AFTER DELETE", async () =>
        {
            await using var eraser = new ProcesoDeBorrado(Fixture, ahead: TimeSpan.Zero);
            await eraser.RunAsync(Ct);
        });

        (await FootprintAsync(_tenant)).Should().Be(before);
        (await ProjectionAsync(_tenant)).SourceSequence.Should().Be(2);
        (await PendingAsync()).Should().Match<TenantErasureRecord>(e => e.Attempts == 1 && e.LastError == "Borrado impedido" && e.NextAttemptAt > e.RequestedAt);

        var kept = await SeedOneAsync("G" + Unique, After);
        await using var again = new ProcesoDeBorrado(Fixture);
        await again.RunAsync(Ct);
        await using var check = Fixture.CreateContext(_tenant);
        (await check.Parties.Select(p => p.Id).ToListAsync(Ct)).Should().Equal(kept);
        (await PendingAsync()).Should().BeNull();
    }

    [Fact]
    public async Task Un_mensaje_que_llega_tarde_conserva_lo_cargado_despues_del_instante()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        var oldCompany = await SeedAsync(_tenant, "H" + Unique, Before);
        await SeedOneAsync("I" + Unique, Reset);
        await SeedAsync(_tenant, "J" + Unique, After);
        var orphan = await SeedOneAsync("K" + Unique, After, oldCompany);
        await using var editor = Fixture.CreateContext(_tenant);
        var repository = new PartyRepository(editor);
        var editing = (await repository.GetAsync(orphan, Ct))!;
        var operation = new PartyOperation(Actor, new DateOnly(2026, 12, 24), await repository.GetCatalogsAsync(Ct), new PartyFacts());

        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        (await FootprintAsync(_tenant)).Should().Be(new Footprint(4, 4, 3, 8), "el creado justo en el instante también se borra");
        await using var context = Fixture.CreateContext(_tenant);
        var parties = await context.Parties.AsNoTracking().Include(p => p.Roles).ToListAsync(Ct);
        parties.Should().OnlyContain(p => p.CreatedAt == After);
        parties.Should().OnlyContain(p => p.Id == orphan ? p.Version == editing.Version + 1 && p.Roles.Count == 0 : p.Roles.Count == 1,
            "solo pierde su rol, y sube de versión, el que era cliente de una empresa borrada");

        editing.Rename(new PartyNames("Editado", null), operation).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(editing, Ct);
        var save = () => new SqlServerUnitOfWork(editor).SaveChangesAsync(Ct);
        await save.Should().ThrowAsync<ConcurrencyConflictException>("la edición empezó antes del borrado");
    }
}

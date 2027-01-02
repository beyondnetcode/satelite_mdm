using Doukast.Tenancy.Projection;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Application.TenantErasures;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Services;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Mdm.Infrastructure.TenantErasures;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// D-127: el borrado va por lotes y se puede cortar en cualquiera. Ningún servicio ni socio se queda a medias, otra réplica lo termina, y lo que
/// llega mientras tanto ni se pierde ni lo atasca. Qué se borra está en <see cref="BorradoDeDatosDelTenantTest"/>.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class BorradoPorLotesTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture), IAsyncLifetime
{
    private static readonly DateTimeOffset Reset = new(2026, 12, 24, 10, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Before = Reset.AddHours(-1);
    private static readonly DateTimeOffset After = Reset.AddHours(1);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly Guid _tenant = Guid.NewGuid();

    public async ValueTask InitializeAsync()
    {
        if (Fixture.IsAvailable)
        {
            await Fixture.ProjectTenantAsync(_tenant);
        }
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    private Task OrderAsync(DateTimeOffset? until) => ProcesoDeBorrado.OrderAsync(Fixture, _tenant, until);

    private async Task RunAsync(int size = 500)
    {
        await using var eraser = new ProcesoDeBorrado(Fixture, size);
        await eraser.RunAsync(Ct);
    }

    private async Task<TenantErasureRecord?> PendingAsync(Guid? tenant = null)
    {
        await using var context = Fixture.CreateContext(Guid.Empty);
        return await context.TenantErasures.AsNoTracking().SingleOrDefaultAsync(e => e.TenantId == (tenant ?? _tenant), Ct);
    }

    private async Task<Guid> CompanyAsync(string code) => (await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, code + Unique)).Company;

    private async Task<Guid> ServiceAsync(string code, params Guid[] companies)
    {
        var service = await AsociacionesDeServiciosTest.ServiceAsync(Fixture, _tenant, code);
        foreach (var company in companies)
        {
            await AssignAsync(service, company);
        }

        return service;
    }

    private async Task AssignAsync(Guid service, Guid company) =>
        (await AsociacionesDeServiciosTest.AssignAsync(Fixture, _tenant, (service, UsageKind.SALE), AsociacionesDeServiciosTest.Depot(company))).IsSuccess.Should().BeTrue();

    private async Task<Guid> PartyAsync(string code, Guid? company = null, Guid? tenant = null)
    {
        await using var context = Fixture.CreateContext(tenant ?? _tenant);
        var id = (await AddPartyAsync(context, code + Unique, company)).PartyId;
        await context.SaveChangesAsync(Ct);
        return id;
    }

    /// <summary>Todo lo del tenant es anterior al instante, salvo lo que se nombra.</summary>
    private async Task AgeAsync(params Guid[] recent)
    {
        await using var context = Fixture.CreateContext(_tenant);
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, x => recent.Contains(x.Id) ? After : Before), Ct);
        await context.Services.ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, x => recent.Contains(x.Id) ? After : Before), Ct);
        await context.Locations.ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, x => recent.Contains(x.Id) ? After : Before), Ct);
        await context.ExternalSystems.ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, x => recent.Contains(x.Id) ? After : Before), Ct);
    }

    /// <summary>Cuántas partes tiene cada servicio y cada socio. Sin las relaciones, que pueden salir antes que sus extremos.</summary>
    private async Task<Dictionary<Guid, string>> WholeAsync()
    {
        await using var context = Fixture.CreateContext(_tenant);
        var services = await context.Services.Select(s => new
        {
            s.Id,
            Parts = new[]
            {
                context.ServiceUsages.Count(x => x.ServiceId == s.Id), context.ServiceUsageAssignments.Count(x => x.ServiceId == s.Id),
                context.ServiceTaxTreatments.Count(x => x.ServiceId == s.Id), context.ServiceHistory.Count(x => x.ServiceId == s.Id),
                context.ExternalReferences.Count(x => x.ServiceId == s.Id),
            },
        }).ToListAsync(Ct);
        var parties = await context.Parties.Select(p => new
        {
            p.Id,
            Parts = new[]
            {
                context.PartyRoles.Count(x => x.PartyId == p.Id), context.Establishments.Count(x => x.PartyId == p.Id),
                context.PartyIdentifiers.Count(x => x.PartyId == p.Id), context.PartyBusinessUnits.Count(x => x.PartyId == p.Id),
                context.FillingSites.Count(x => x.PartyId == p.Id), context.ExternalReferences.Count(x => x.PartyId == p.Id),
                context.PartyBusinessUnitSystems.Count(x => context.PartyBusinessUnits.Any(u => u.Id == x.AssignmentId && u.PartyId == p.Id)),
            },
        }).ToListAsync(Ct);
        return services.Concat(parties).ToDictionary(x => x.Id, x => string.Join(':', x.Parts));
    }

    private async Task<List<OutboxMessageRecord>> MessagesAsync(Guid key)
    {
        await using var context = Fixture.CreateContext(_tenant);
        return await context.OutboxMessages.AsNoTracking().Where(m => m.Key == key.ToString()).OrderBy(m => m.Position).ToListAsync(Ct);
    }

    private static long SequenceOf(OutboxMessageRecord message) =>
        System.Text.Json.JsonDocument.Parse(message.Payload!).RootElement.GetProperty("sequence").GetInt64();

    /// <summary>Lotes de dos: una empresa con cinco servicios y cinco clientes no cabe en ninguno.</summary>
    [Fact]
    public async Task Cortado_tras_cada_lote_ningun_servicio_ni_socio_pendiente_ha_perdido_nada_y_otra_replica_termina()
    {
        RequireSqlServer();
        var (company, sister) = (await CompanyAsync("E"), await CompanyAsync("F"));
        var system = "V" + Unique;
        await ReferenciasExternasTest.AddSystemAsync(Fixture, _tenant, system);
        for (var i = 0; i < 5; i++)
        {
            var (service, customer) = (await ServiceAsync("S" + i, company, sister), await PartyAsync("C" + i, company));
            await ReferenciasExternasTest.LinkAsync(Fixture, _tenant, $"{system}:S{i}", ReferenciasExternasTest.Of(ExternalObjectKinds.Service, service));
            await ReferenciasExternasTest.LinkAsync(Fixture, _tenant, $"{system}:C{i}", ReferenciasExternasTest.Of(ExternalObjectKinds.Party, customer));
            await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "L" + i + Unique);
        }

        await UnidadesYRelacionesTest.RelateAsync(Fixture, _tenant, (company, sister));
        await UnidadesYRelacionesTest.AnnulledAsync(Fixture, _tenant, (company, sister));
        var (keptService, keptCustomer) = (await ServiceAsync("NUEVO", company), await PartyAsync("N", company));
        await AgeAsync(keptService, keptCustomer);
        var whole = await WholeAsync();
        await OrderAsync(Reset);

        var cuts = 0;
        while (await PendingAsync() is not null)
        {
            await using var replica = new ProcesoDeBorrado(Fixture, 2);
            await replica.RunUntilCutAsync(++cuts, Ct);
            var left = await WholeAsync();
            left.Where(x => x.Key != keptService && x.Key != keptCustomer && whole[x.Key] != x.Value).Should().BeEmpty("corte {0}", cuts);
            cuts.Should().BeLessThan(100);
        }

        cuts.Should().BeGreaterThan(5);
        (await WholeAsync()).Keys.Should().BeEquivalentTo([keptService, keptCustomer]);
        await using var context = Fixture.CreateContext(_tenant);
        (await context.Locations.CountAsync(Ct) + await context.ExternalSystems.CountAsync(Ct) + await context.PartyRelationships.CountAsync(Ct) + await context.ExternalReferences.CountAsync(Ct))
            .Should().Be(0);
    }

    [Fact]
    public async Task Dos_empresas_con_un_rol_cada_una_ante_la_otra_salen_juntas()
    {
        RequireSqlServer();
        var (one, two) = (await PartyAsync("A"), await PartyAsync("B"));
        await using var context = Fixture.CreateContext(_tenant);
        await context.PartyRoles.ExecuteUpdateAsync(s => s.SetProperty(r => r.CompanyPartyId, r => r.PartyId == one ? two : one), Ct);
        await AgeAsync();
        await OrderAsync(Reset);

        await RunAsync(1);

        (await context.Parties.CountAsync(Ct) + await context.PartyRoles.CountAsync(Ct)).Should().Be(0);
        (await PendingAsync()).Should().BeNull();
    }

    [Fact]
    public async Task Un_servicio_conservado_pierde_solo_la_empresa_borrada_y_publica_un_unico_estado()
    {
        RequireSqlServer();
        var (gone, kept) = (await CompanyAsync("E"), await CompanyAsync("F"));
        var service = await ServiceAsync("NUEVO", gone, kept);
        await AgeAsync(kept, service);
        var before = await MessagesAsync(service);
        await OrderAsync(Reset);

        await RunAsync(1);

        await using var context = Fixture.CreateContext(_tenant);
        (await context.ServiceUsageAssignments.Select(a => a.PartyId).ToListAsync(Ct)).Should().Equal(kept);
        var after = await MessagesAsync(service);
        after.Should().HaveCount(before.Count + 1).And.OnlyContain(m => m.Type == StateEvents.ServiceStateType);
        SequenceOf(after[^1]).Should().Be(SequenceOf(before[^1]) + 1);
        (await context.Services.Select(s => s.Version).SingleAsync(Ct)).Should().Be(SequenceOf(after[^1]));
        after[^1].Payload.Should().Contain(kept.ToString()).And.NotContain(gone.ToString());
    }

    /// <summary>La petición ya había pasado el guardia: asocia un servicio nuevo con una empresa que se borra cuando ya se desligó todo.</summary>
    [Fact]
    public async Task Una_asociacion_que_llega_despues_de_desligar_hace_repetir_y_no_atasca()
    {
        RequireSqlServer();
        var company = await CompanyAsync("E");
        var service = await ServiceAsync("NUEVO");
        await AgeAsync(service);
        await OrderAsync(Reset);
        await using var eraser = new ProcesoDeBorrado(Fixture);
        eraser.OnCommitted = commits => commits == 5 ? AssignAsync(service, company) : Task.CompletedTask;

        await eraser.RunAsync(Ct);

        (await PendingAsync()).Should().BeNull();
        await using var context = Fixture.CreateContext(_tenant);
        (await context.Parties.AnyAsync(Ct) || await context.ServiceUsageAssignments.AnyAsync(Ct)).Should().BeFalse();
        (await context.Services.Select(s => s.Id).ToListAsync(Ct)).Should().Equal(service);
        var sequences = (await MessagesAsync(service)).ConvertAll(SequenceOf);
        sequences.Should().BeInAscendingOrder().And.OnlyHaveUniqueItems();
    }

    [Fact]
    public async Task Las_referencias_a_un_sistema_borrado_salen_por_lotes_sin_tocar_el_servicio_conservado()
    {
        RequireSqlServer();
        var system = "V" + Unique;
        await ReferenciasExternasTest.AddSystemAsync(Fixture, _tenant, system);
        var service = await ServiceAsync("NUEVO");
        List<Guid> parties = [];
        for (var i = 0; i < 4; i++)
        {
            parties.Add(await PartyAsync("N" + i));
            await ReferenciasExternasTest.LinkAsync(Fixture, _tenant, $"{system}:{i}", ReferenciasExternasTest.Of(ExternalObjectKinds.Party, parties[i]));
        }

        await ReferenciasExternasTest.LinkAsync(Fixture, _tenant, system + ":S", ReferenciasExternasTest.Of(ExternalObjectKinds.Service, service));
        await AgeAsync([service, .. parties]);
        await using var context = Fixture.CreateContext(_tenant);
        var version = await context.Services.Select(s => s.Version).SingleAsync(Ct);
        var messages = (await MessagesAsync(service)).Count;
        await OrderAsync(Reset);

        await RunAsync(2);

        (await context.ExternalSystems.CountAsync(Ct) + await context.ExternalReferences.CountAsync(Ct)).Should().Be(0);
        (await context.Services.Select(s => s.Version).SingleAsync(Ct)).Should().Be(version);
        (await MessagesAsync(service)).Should().HaveCount(messages);
        (await context.Parties.CountAsync(Ct)).Should().Be(4);
    }

    [Fact]
    public async Task Dos_procesos_a_la_vez_y_trabaja_uno_solo()
    {
        RequireSqlServer();
        await PartyAsync("A");
        await OrderAsync(null);
        await using var first = new ProcesoDeBorrado(Fixture);
        await using var second = new ProcesoDeBorrado(Fixture);
        var secondWorked = new List<bool>();
        first.OnCommitted = async commits =>
        {
            if (commits == 1)
            {
                secondWorked.Add(await second.ProcessNextAsync(Ct));
            }
        };

        await first.RunAsync(Ct);

        secondWorked.Should().Equal(false);
        (await PendingAsync()).Should().BeNull();
    }

    /// <summary>Otra petición a mitad: la que borra más manda, y nunca menos de lo que ya se pidió.</summary>
    [Theory]
    [InlineData(2, 0)]
    [InlineData(-2, 1)]
    [InlineData(null, 0)]
    public async Task Otra_peticion_a_mitad_se_funde_con_la_que_se_trabaja(int? hours, int left)
    {
        RequireSqlServer();
        await PartyAsync("A");
        var recent = await PartyAsync("B");
        await AgeAsync(recent);
        await OrderAsync(Reset);
        DateTimeOffset? until = hours is { } h ? Reset.AddHours(h) : null;
        await using var eraser = new ProcesoDeBorrado(Fixture);
        eraser.OnCommitted = commits => commits == 3 ? OrderAsync(until) : Task.CompletedTask;

        await eraser.RunAsync(Ct);

        await using var context = Fixture.CreateContext(_tenant);
        (await context.Parties.CountAsync(Ct)).Should().Be(left);
        (await PendingAsync()).Should().BeNull();
    }

    [Fact]
    public async Task Una_peticion_que_llega_justo_antes_de_cerrar_no_se_pierde()
    {
        RequireSqlServer();
        await PartyAsync("A");
        await AgeAsync();
        await OrderAsync(Before.AddHours(-1));
        await using var context = Fixture.CreateContext(_tenant);
        var steps = TenantErasureSteps.Of(context, new TenantErasure(_tenant, null)).Count;
        await using var eraser = new ProcesoDeBorrado(Fixture);

        // La pasada no encuentra nada; tras su última fase, y antes de quitar la fila, llega otra.
        eraser.OnCommitted = commits => commits == steps ? OrderAsync(Reset) : Task.CompletedTask;
        await eraser.RunAsync(Ct);

        (await context.Parties.AnyAsync(Ct)).Should().BeFalse();
        (await PendingAsync()).Should().BeNull();
    }

    [Fact]
    public async Task En_un_reinicio_lo_que_se_guarda_mientras_se_cierra_se_conserva()
    {
        RequireSqlServer();
        await PartyAsync("A");
        await AgeAsync();
        await OrderAsync(Reset);
        var late = Guid.Empty;
        await using var eraser = new ProcesoDeBorrado(Fixture);
        eraser.OnCommitted = async commits => late = commits == 20 ? await PartyAsync("B") : late;

        await eraser.RunAsync(Ct);

        await using var context = Fixture.CreateContext(_tenant);
        late.Should().NotBeEmpty();
        (await context.Parties.Select(p => p.Id).ToListAsync(Ct)).Should().Equal(late);
    }

    [Fact]
    public async Task En_una_baja_espera_dos_minutos_y_borra_lo_que_aun_se_guardo()
    {
        RequireSqlServer();
        await PartyAsync("A");
        await OrderAsync(null);
        await using (var eraser = new ProcesoDeBorrado(Fixture, ahead: TimeSpan.Zero))
        {
            await eraser.RunAsync(Ct);
        }

        (await PendingAsync()).Should().Match<TenantErasureRecord>(e => e.NextAttemptAt == e.RequestedAt.AddMinutes(2) && e.Attempts == 0);
        await PartyAsync("B");

        await RunAsync();

        await using var context = Fixture.CreateContext(_tenant);
        (await context.Parties.AnyAsync(Ct)).Should().BeFalse();
        (await PendingAsync()).Should().BeNull();
    }

    [Fact]
    public async Task Cada_ubicacion_y_servicio_borrado_deja_una_sola_baja()
    {
        RequireSqlServer();
        var service = await ServiceAsync("SV");
        var locations = new List<Guid>();
        for (var i = 0; i < 5; i++)
        {
            locations.Add((await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "L" + i + Unique)).Location);
        }

        // Una cadena: cada una dentro de la anterior, y la última es nueva.
        await using var context = Fixture.CreateContext(_tenant);
        for (var i = 1; i < 5; i++)
        {
            var (id, parent) = (locations[i], locations[i - 1]);
            await context.Locations.Where(l => l.Id == id).ExecuteUpdateAsync(s => s.SetProperty(l => l.ParentLocationId, parent), Ct);
        }

        await AgeAsync(locations[4]);
        var version = await context.Locations.Where(l => l.Id == locations[4]).Select(l => l.Version).SingleAsync(Ct);
        await OrderAsync(Reset);

        await RunAsync(2);

        foreach (var id in locations.Take(4).Append(service))
        {
            (await MessagesAsync(id)).Should().ContainSingle().Which.Payload.Should().BeNull();
        }

        var last = (await MessagesAsync(locations[4]))[^1];
        SequenceOf(last).Should().Be(version + 1);
        last.Payload.Should().NotContain(locations[3].ToString());
    }

    [Fact]
    public async Task Si_se_republica_a_la_vez_el_ultimo_registro_de_cada_clave_borrada_es_la_baja()
    {
        RequireSqlServer();
        var keys = new List<Guid>();
        for (var i = 0; i < 12; i++)
        {
            keys.Add((await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "L" + i + Unique)).Location);
            keys.Add(await ServiceAsync("S" + i));
        }

        await OrderAsync(null);
        await using var eraser = new ProcesoDeBorrado(Fixture, 2);
        var republisher = new StateRepublisher(eraser.Services.GetRequiredService<IServiceScopeFactory>(), eraser.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<KafkaOptions>>());
        var erasing = eraser.RunAsync(Ct);
        var published = 0;
        try
        {
            while (!erasing.IsCompleted)
            {
                published += await republisher.LocationsAsync(_tenant, Ct) + await republisher.ServicesAsync(_tenant, Ct);
            }
        }
        finally
        {
            // Aunque falle: un borrado en marcha retendría el turno de las pruebas siguientes.
            await erasing;
        }

        published.Should().BePositive();
        foreach (var key in keys)
        {
            (await MessagesAsync(key))[^1].Payload.Should().BeNull();
        }
    }

    /// <summary>
    /// Otra transacción cambia una parte de la ubicación y luego la ubicación, al revés de como las lee el tramo: un abrazo mortal que siempre pierde
    /// el tramo. Al repetirlo sale lo que dejó la otra.
    /// </summary>
    [Fact]
    public async Task Un_tramo_republicado_que_pierde_un_abrazo_mortal_se_repite()
    {
        RequireSqlServer();
        var location = (await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "L" + Unique)).Location;
        await using var replica = new ProcesoDeBorrado(Fixture);
        var republisher = new StateRepublisher(replica.Services.GetRequiredService<IServiceScopeFactory>(), replica.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<KafkaOptions>>());
        await using var other = Fixture.CreateContext(_tenant);
        other.LocationIdentifiers.Add(new LocationIdentifierRecord { Id = Guid.NewGuid(), TenantId = _tenant, LocationId = location, Scheme = "GLN", Value = "G" + Unique, ValidFrom = new DateOnly(2026, 1, 1) });
        await other.SaveChangesAsync(Ct);
        await using var transaction = await other.Database.BeginTransactionAsync(Ct);
        await other.Database.ExecuteSqlRawAsync("SET DEADLOCK_PRIORITY HIGH", Ct);
        await other.LocationIdentifiers.Where(i => i.LocationId == location).ExecuteDeleteAsync(Ct);

        var republishing = republisher.LocationsAsync(_tenant, Ct);
        await UntilSomeoneWaitsForAsync(other);
        await other.Locations.Where(l => l.Id == location).ExecuteUpdateAsync(s => s.SetProperty(l => l.Version, l => l.Version + 1), Ct);
        await transaction.CommitAsync(Ct);

        (await republishing).Should().Be(1);
        replica.Started.Should().Be(3, "el tramo perdido, el repetido y el último, vacío");
        var version = await other.Locations.Select(l => l.Version).SingleAsync(Ct);
        var last = (await MessagesAsync(location))[^1];
        SequenceOf(last).Should().Be(version);
        last.Payload.Should().NotContain("G" + Unique);
    }

    /// <summary>Hasta que otra conexión espere un bloqueo que retiene la de <paramref name="holder"/>.</summary>
    private async Task UntilSomeoneWaitsForAsync(MdmDbContext holder)
    {
        var session = await holder.Database.SqlQueryRaw<int>("SELECT CAST(@@SPID AS int) AS [Value]").SingleAsync(Ct);
        await using var monitor = Fixture.CreateContext(Guid.Empty);
        for (var i = 0; i < 300; i++)
        {
            if (await monitor.Database.SqlQuery<int>($"SELECT CAST(session_id AS int) AS [Value] FROM sys.dm_exec_requests WHERE blocking_session_id = {session}").AnyAsync(Ct))
            {
                return;
            }

            await Task.Delay(50, Ct);
        }

        Assert.Fail("Nadie llegó a esperar.");
    }

    [Fact]
    public async Task Un_tenant_que_falla_siempre_no_frena_a_otro_y_la_sonda_avisa()
    {
        RequireSqlServer();
        var other = Guid.NewGuid();
        await Fixture.ProjectTenantAsync(other);
        await PartyAsync("A");
        await PartyAsync("B", tenant: other);
        await using var admin = Fixture.CreateContext(Guid.Empty);
#pragma warning disable EF1002 // El único valor es un Guid de la propia prueba, y un DDL no admite parámetros.
        await admin.Database.ExecuteSqlRawAsync(
            $"CREATE TRIGGER [mdm].[TR_Lotes] ON [mdm].[Parties] AFTER DELETE AS IF EXISTS (SELECT 1 FROM deleted WHERE [TenantId] = '{_tenant}') THROW 51000, 'Borrado impedido', 1;", Ct);
#pragma warning restore EF1002
        try
        {
            await OrderAsync(Reset.AddYears(1));
            await ProcesoDeBorrado.OrderAsync(Fixture, other, Reset.AddYears(1));
            await using var eraser = new ProcesoDeBorrado(Fixture, ahead: TimeSpan.Zero);

            await eraser.RunAsync(Ct);

            (await PendingAsync(other)).Should().BeNull();
            (await PendingAsync()).Should().Match<TenantErasureRecord>(e => e.Attempts >= 1 && e.LastError == "Borrado impedido");
            (await HealthAsync(TimeSpan.Zero)).Should().Match<TenantErasureHealth>(h => h.Pending >= 1 && h.StalledSeconds == null);
            (await HealthAsync(TimeSpan.FromMinutes(16))).StalledSeconds.Should().BeGreaterThan(15 * 60);
        }
        finally
        {
            await admin.Database.ExecuteSqlRawAsync("DROP TRIGGER [mdm].[TR_Lotes]", CancellationToken.None);
        }

        await RunAsync();
        (await PendingAsync()).Should().BeNull();
    }

    /// <summary>El proceso atiende a otro: quien espera su turno no está parado. Sí lo está si falla, o si tampoco avanza el otro.</summary>
    [Theory]
    [InlineData(0, 1, false)]
    [InlineData(3, 1, true)]
    [InlineData(0, 16, true)]
    public async Task La_sonda_distingue_esperar_turno_de_estar_parado(int attempts, int otherIdle, bool stalled)
    {
        RequireSqlServer();
        var other = Guid.NewGuid();
        await using var context = Fixture.CreateContext(Guid.Empty);
        var now = DateTimeOffset.UtcNow;
        context.TenantErasures.AddRange(
            new TenantErasureRecord { TenantId = _tenant, RequestedAt = now.AddMinutes(-40), Revision = 1, Attempts = attempts, NextAttemptAt = now.AddDays(1), LastProgressAt = now.AddMinutes(-40) },
            new TenantErasureRecord { TenantId = other, RequestedAt = now.AddMinutes(-50), Revision = 1, NextAttemptAt = now.AddDays(1), LastProgressAt = now.AddMinutes(-otherIdle) });
        await context.SaveChangesAsync(Ct);

        var health = await HealthAsync(TimeSpan.Zero);

        await context.TenantErasures.Where(e => e.TenantId == _tenant || e.TenantId == other).ExecuteDeleteAsync(Ct);
        health.Should().Match<TenantErasureHealth>(h => h.Pending == 2 && (h.StalledSeconds > 15 * 60) == stalled);
    }

    [Fact]
    public async Task Al_terminar_uno_el_que_esperaba_turno_cuenta_desde_entonces()
    {
        RequireSqlServer();
        var waiting = Guid.NewGuid();
        await using var context = Fixture.CreateContext(Guid.Empty);
        var now = DateTimeOffset.UtcNow;
        context.TenantErasures.Add(
            new TenantErasureRecord { TenantId = waiting, RequestedAt = now.AddMinutes(-40), Revision = 1, NextAttemptAt = now.AddDays(1), LastProgressAt = now.AddMinutes(-40) });
        await context.SaveChangesAsync(Ct);
        await OrderAsync(Reset);

        await RunAsync();

        (await PendingAsync()).Should().BeNull();
        var health = await HealthAsync(TimeSpan.Zero);
        await context.TenantErasures.Where(e => e.TenantId == waiting).ExecuteDeleteAsync(Ct);
        health.Should().Be(new TenantErasureHealth(1, null));
    }

    private async Task<TenantErasureHealth> HealthAsync(TimeSpan ahead)
    {
        await using var replica = new ProcesoDeBorrado(Fixture, ahead: ahead);
        await using var scope = replica.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ITenantErasures>().CheckAsync(Ct);
    }

    /// <summary>Otra transacción retiene un socio: el lote se parte hasta quedarse en los que sí puede borrar, y lo demás espera.</summary>
    [Fact]
    public async Task Si_algo_esta_bloqueado_parte_el_lote_y_sigue_mas_tarde()
    {
        RequireSqlServer();
        for (var i = 0; i < 4; i++)
        {
            await PartyAsync("P" + i);
        }

        await using var context = Fixture.CreateContext(_tenant);
        var ids = await context.Parties.OrderBy(p => p.Id).Select(p => p.Id).ToListAsync(Ct);
        await OrderAsync(null);
        await using (var transaction = await context.Database.BeginTransactionAsync(Ct))
        {
            var held = ids[1];
            await context.Parties.Where(p => p.Id == held).ExecuteUpdateAsync(s => s.SetProperty(p => p.Version, p => p.Version + 1), Ct);
            await using var eraser = new ProcesoDeBorrado(Fixture, 4, TimeSpan.Zero) { LockTimeout = TimeSpan.FromMilliseconds(200) };
            await eraser.RunAsync(Ct);
            (await PendingAsync()).Should().Match<TenantErasureRecord>(e => e.Attempts == 1 && e.LastError != null && e.LastProgressAt > e.RequestedAt);
            await transaction.RollbackAsync(Ct);
        }

        (await context.Parties.OrderBy(p => p.Id).Select(p => p.Id).ToListAsync(Ct)).Should().Equal(ids.Skip(1));
        await RunAsync();
        (await context.Parties.AnyAsync(Ct)).Should().BeFalse();
    }

    /// <summary>El bloqueo se suelta al partirse el primer lote: 16 socios salen en lotes de 4 y 8, y los 4 que quedan, juntos.</summary>
    [Fact]
    public async Task Tras_un_bloqueo_pasajero_los_lotes_vuelven_al_tamano_configurado()
    {
        RequireSqlServer();
        for (var i = 0; i < 16; i++)
        {
            await PartyAsync("P" + i.ToString("D2", System.Globalization.CultureInfo.InvariantCulture));
        }

        await using var context = Fixture.CreateContext(_tenant);
        var held = await context.Parties.OrderBy(p => p.Id).Select(p => p.Id).FirstAsync(Ct);
        var steps = TenantErasureSteps.Of(context, new TenantErasure(_tenant, null)).Count;
        await OrderAsync(null);
        await using var transaction = await context.Database.BeginTransactionAsync(Ct);
        await context.Parties.Where(p => p.Id == held).ExecuteUpdateAsync(s => s.SetProperty(p => p.Version, p => p.Version + 1), Ct);
        await using var eraser = new ProcesoDeBorrado(Fixture, 8) { LockTimeout = TimeSpan.FromMilliseconds(500) };
        var (commits, splits) = (0, new List<string>());
        eraser.OnCommitted = count =>
        {
            commits = count;
            return Task.CompletedTask;
        };
        eraser.OnSplit = message =>
        {
            splits.Add(message);
            transaction.Rollback();
        };

        await eraser.RunAsync(Ct);

        (await context.Parties.AnyAsync(Ct)).Should().BeFalse();
        splits.Should().ContainSingle().Which.Should().Contain("PartySteps.OthersAsync").And.Contain("Size = 8").And.Contain("1222");
        commits.Should().Be((2 * steps) + 3, "dos pasadas, la segunda vacía, y tres lotes de socios");
    }

    /// <summary>Si el bloqueo subiera a la tabla, ningún otro tenant podría guardar un servicio hasta que se confirmara el lote.</summary>
    [Fact]
    public async Task Un_servicio_con_mucho_historial_no_bloquea_la_tabla_de_todos()
    {
        RequireSqlServer();
        var service = await ServiceAsync("SV");
        await using var context = Fixture.CreateContext(_tenant);
        await context.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO [mdm].[ServiceHistory] ([ServiceId], [Version], [TenantId], [EventType], [OccurredAt], [Actor])
            SELECT h.[ServiceId], g.[value], h.[TenantId], h.[EventType], h.[OccurredAt], h.[Actor]
            FROM [mdm].[ServiceHistory] h CROSS JOIN GENERATE_SERIES(1000, 9999) g WHERE h.[ServiceId] = {service} AND h.[Version] = 1
            """,
            Ct);
        var before = await EscalationsAsync(context);
        await OrderAsync(null);

        await RunAsync();

        (await context.ServiceHistory.AnyAsync(Ct)).Should().BeFalse();
        (await EscalationsAsync(context)).Should().Be(before);
    }

    private static Task<long> EscalationsAsync(MdmDbContext context) => context.Database.SqlQueryRaw<long>(
        "SELECT ISNULL(SUM(index_lock_promotion_count), 0) AS [Value] FROM sys.dm_db_index_operational_stats(DB_ID(), OBJECT_ID('mdm.ServiceHistory'), NULL, NULL)").SingleAsync(Ct);

    /// <summary>Durante el despliegue, una réplica anterior puede borrarlo todo en una transacción aunque haya un borrado pendiente.</summary>
    [Fact]
    public async Task Si_otro_lo_borro_todo_de_una_vez_el_pendiente_se_cierra()
    {
        RequireSqlServer();
        await PartyAsync("A");
        await ServiceAsync("SV");
        await OrderAsync(null);
        await using var context = Fixture.CreateContext(_tenant);
        await using (var transaction = await context.Database.BeginTransactionAsync(Ct))
        {
            await ProcesoDeBorrado.EraseAsync(context, new TenantErasure(_tenant, null));
            await transaction.CommitAsync(Ct);
        }

        await RunAsync();

        (await PendingAsync()).Should().BeNull();
        (await context.Parties.AnyAsync(Ct)).Should().BeFalse();
    }
}

using System.Text;
using System.Text.Json;
using Confluent.Kafka;
using Confluent.Kafka.Admin;
using Doukast.Tenancy.Projection;
using FluentAssertions;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Services;
using Mdm.Infrastructure.Imports;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Mdm.Application.Geography.Imports;
using Mdm.Application.Geography.Imports.Abstractions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Testcontainers.Kafka;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// La prueba de la etapa 4 de AA-MDM-002: otro sistema mantiene su copia de puertos, ubicaciones y servicios solo con eventos. SQL Server y Kafka
/// son reales; la copia (<see cref="OtherSystem"/>) no ve la base, solo los topics.
/// </summary>
[Collection(OwnMsSqlCollection.Name)]
public sealed class CopiaPorEventosTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture), IAsyncDisposable
{
    private const string PlaceTopic = "prueba.mdm.place.state";
    private const string LocationTopic = "prueba.mdm.location.state";
    private const string ServiceTopic = "prueba.mdm.service.state";
    private const string Header = "Change,Country,Location,Name,NameWoDiacritics,Subdivision,Status,Function,Date,IATA,Coordinates,Remarks\n";
    private const string Callao = ",PE,CLL,Callao,Callao,CAL,AI,1--45---,0401,,1203S 07709W,\n";
    private const string Paita = ",PE,PAI,Paita,Paita,PIU,AI,1-------,0401,,0505S 08107W,\n";
    private static readonly Guid Tenant = Guid.Parse("b2b2b2b2-0000-0000-0000-00000000000b");
    private static readonly DateOnly Today = new(2026, 6, 15);

    private KafkaContainer? _kafka;

    /// <summary>Solo lo arranca la prueba que lo usa. Los topics se crean antes de publicar y compactados, como al desplegar.</summary>
    private async Task RequireKafkaAsync()
    {
        try
        {
            _kafka = new KafkaBuilder("apache/kafka:4.1.1").Build();
            await _kafka.StartAsync();
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            Assert.Skip($"Docker/Kafka no disponible: {ex.GetType().Name}: {ex.Message.Split('\n', 2)[0]}");
        }

        using var admin = new AdminClientBuilder(new AdminClientConfig { BootstrapServers = _kafka.GetBootstrapAddress() }).Build();
        var compacted = new Dictionary<string, string> { ["cleanup.policy"] = "compact" };
        await admin.CreateTopicsAsync(new[] { PlaceTopic, LocationTopic, ServiceTopic }
            .Select(t => new TopicSpecification { Name = t, NumPartitions = 1, ReplicationFactor = 1, Configs = compacted }));
    }

    public async ValueTask DisposeAsync()
    {
        if (_kafka is not null)
        {
            await _kafka.DisposeAsync();
        }
    }

    [Fact]
    public async Task Otro_sistema_mantiene_su_copia_solo_con_eventos()
    {
        RequireSqlServer();
        await RequireKafkaAsync();
        await using var services = Services();
        using var other = new OtherSystem(_kafka!.GetBootstrapAddress(), [PlaceTopic, LocationTopic, ServiceTopic]);

        // Lo que ya había antes de publicar: la copia empieza con todos los lugares.
        using var publisher = new KafkaOutboxPublisher(KafkaSettings());
        var dispatcher = Dispatcher(services, publisher);
        await dispatcher.RepublishAllAsync(CancellationToken.None);
        await DrainAsync(dispatcher);
        other.CatchUp();
        other.Places.Should().HaveCount(await CountPlacesAsync());

        // Llegan los puertos por importación.
        var first = await ImportAsync(services, Header + Callao + Paita, "2026-1");
        first.Should().Match<ImportBatchRecord>(b => b.AddedCount == 2 && b.AppliedCount == 2 && b.StatusId == ImportStatus.Applied.Id);
        await DrainAsync(dispatcher);
        other.CatchUp();
        var port = other.PortByCode("PECLL");
        port.GetProperty("officialName").GetString().Should().Be("Callao");
        port.GetProperty("tradeLocation").GetProperty("usableInTradeDocuments").GetBoolean().Should().BeTrue();
        port.GetProperty("redistribution").GetString().Should().Be("InternalOnly");
        port.GetProperty("point").GetProperty("latitude").GetDecimal().Should().Be(-12.05m);

        // La edición siguiente renombra uno, le quita una función y retira el otro.
        var second = await ImportAsync(services, Header + ",PE,CLL,Puerto del Callao,Puerto del Callao,CAL,AI,1--4----,0401,,1203S 07709W,\n", "2026-2");
        second.Should().Match<ImportBatchRecord>(b => b.ChangedCount == 1 && b.RemovedCount == 1 && b.AppliedCount == 2 && b.FailedCount == 0);
        await DrainAsync(dispatcher);
        other.CatchUp();
        port = other.PortByCode("PECLL");
        port.GetProperty("officialName").GetString().Should().Be("Puerto del Callao");
        port.GetProperty("tradeLocation").GetProperty("functions").GetArrayLength().Should().Be(2);
        port.GetProperty("names").EnumerateArray().Select(n => n.GetProperty("name").GetString()).Should().Contain("Callao", "el nombre anterior se conserva con su fin");
        other.PortByCode("PEPAI").GetProperty("status").GetString().Should().Be("Inactive");

        // Una ubicación de un tenant se crea y se corrige; al borrar sus datos, desaparece de la copia.
        var location = await RegisterLocationAsync(port.GetProperty("placeId").GetGuid());
        await DrainAsync(dispatcher);
        other.CatchUp();
        other.Locations[location].GetProperty("geoPlaceId").GetGuid().Should().Be(port.GetProperty("placeId").GetGuid());
        await CorrectLocationAsync(location);
        await DrainAsync(dispatcher);
        other.CatchUp();
        other.Locations[location].GetProperty("name").GetString().Should().Be("Patio corregido");

        // Un servicio, también cuando solo cambia con qué empresa se usa.
        var company = (await UnidadesYRelacionesTest.SeedAsync(Fixture, Tenant, "K" + Unique)).Company;
        var service = await AsociacionesDeServiciosTest.ServiceAsync(Fixture, Tenant, "K" + Unique);
        await DrainAsync(dispatcher);
        other.CatchUp();
        other.CompaniesOf(service).Should().BeEmpty();
        (await AsociacionesDeServiciosTest.AssignAsync(Fixture, Tenant, (service, UsageKind.SALE), AsociacionesDeServiciosTest.Depot(company))).IsSuccess.Should().BeTrue();
        await DrainAsync(dispatcher);
        other.CatchUp();
        other.CompaniesOf(service).Should().Equal(company);

        await EraseTenantAsync();
        await DrainAsync(dispatcher);
        other.CatchUp();
        other.Locations.Should().NotContainKey(location);
        other.Services.Should().NotContainKey(service);
        var kept = await AsociacionesDeServiciosTest.ServiceAsync(Fixture, Tenant, "K2" + Unique);
        await DrainAsync(dispatcher);
        other.CatchUp();

        // Repetir todo no cambia nada: la copia descarta lo que ya tiene y es igual a la base.
        var before = other.Applied;
        await dispatcher.RepublishAllAsync(CancellationToken.None);
        await DrainAsync(dispatcher);
        other.CatchUp();
        other.Applied.Should().Be(before);
        other.Services.Should().ContainKey(kept);
        other.Places.Should().HaveCount(await CountPlacesAsync());
        await ShouldMatchAsync(other);
    }

    [Fact]
    public async Task Un_lote_revisado_sobre_un_lugar_que_ya_cambio_queda_desactualizado_y_no_se_aplica()
    {
        RequireSqlServer();
        await using var services = Services();
        await ImportAsync(services, Header + ",CL,VAP,Valparaiso,Valparaiso,VS,AI,1-------,0401,,3302S 07138W,\n", "2026-1");
        var id = await UploadAsync(services, Header + ",CL,VAP,Valparaiso Puerto,Valparaiso Puerto,VS,AI,1-------,0401,,3302S 07138W,\n", "2026-2");
        await services.GetRequiredService<GeoImportProcessor>().ProcessNextAsync(CancellationToken.None);
        await using var context = Fixture.CreateContext();
        await context.GeoPlaces.Where(p => p.PathSegment == "CLVAP").ExecuteUpdateAsync(s => s.SetProperty(p => p.Version, p => p.Version + 1));

        (await new GeoImportRepository(context, TimeProvider.System).IsStaleAsync(id, CancellationToken.None)).Should().BeTrue();

        // Si el cambio llega después de aprobar, la diferencia falla y el lugar sigue como estaba.
        await ApproveAsync(id, isStale: false);
        await services.GetRequiredService<GeoImportProcessor>().ProcessNextAsync(CancellationToken.None);
        var batch = await context.ImportBatches.AsNoTracking().SingleAsync(b => b.Id == id);
        batch.Should().Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.AppliedWithErrors.Id && b.FailedCount == 1);
        (await context.GeoPlaces.AsNoTracking().SingleAsync(p => p.PathSegment == "CLVAP")).OfficialName.Should().Be("Valparaiso");
    }

    [Fact]
    public async Task Un_lote_cortado_a_medias_sigue_y_un_archivo_ilegible_queda_fallido_con_su_motivo()
    {
        RequireSqlServer();
        await using var services = Services();
        var processor = services.GetRequiredService<GeoImportProcessor>();
        await using var context = Fixture.CreateContext();
        Task<ImportBatchRecord> ReadAsync(Guid batch) => context.ImportBatches.AsNoTracking().SingleAsync(b => b.Id == batch);
        Task CutAtAsync(Guid batch, ImportStatus status) =>
            context.ImportBatches.Where(b => b.Id == batch).ExecuteUpdateAsync(s => s.SetProperty(b => b.StatusId, (byte)status.Id));

        // Se cortó mientras comparaba: empieza de nuevo, y cada paso sube la versión.
        var id = await UploadAsync(services, Header + ",EC,MEC,Manta,Manta,M,AI,1-------,0401,,0057S 08043W,\n", "2026-1", country: "EC");
        await CutAtAsync(id, ImportStatus.Parsing);
        await processor.ProcessNextAsync(CancellationToken.None);
        (await ReadAsync(id)).Should().Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.ReadyForReview.Id && b.AddedCount == 1 && b.Version == 3);

        // Se cortó mientras aplicaba: sigue por lo que queda.
        await ApproveAsync(id, isStale: false);
        await CutAtAsync(id, ImportStatus.Applying);
        await processor.ProcessNextAsync(CancellationToken.None);
        (await ReadAsync(id)).Should().Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.Applied.Id && b.AppliedCount == 1 && b.FailedCount == 0);

        // La base es de todas las pruebas: activo, el puerto contaría como retirado en el lote de otra.
        await context.GeoPlaces.Where(p => p.PathSegment == "ECMEC").ExecuteUpdateAsync(s => s.SetProperty(p => p.StatusId, (byte)PlaceStatus.Inactive.Id));

        var broken = await UploadAsync(services, "esto no es una lista de puertos", "2026-2");
        await processor.ProcessNextAsync(CancellationToken.None);
        (await ReadAsync(broken)).Should().Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.Failed.Id && b.FailureReason != null && b.Version == 3);
    }

    /// <summary>D-117: un país desactivado entre la comparación y la aprobación no recibe puertos activos; después, ni siquiera se proponen.</summary>
    [Fact]
    public async Task Un_lote_no_deja_puertos_activos_bajo_un_pais_desactivado()
    {
        RequireSqlServer();
        const string first = ",CN,SHA,Shanghai,Shanghai,SH,AI,1-------,0401,,,\n";
        const string second = ",CN,NGB,Ningbo,Ningbo,ZJ,AI,1-------,0401,,,\n";
        await using var services = Services();
        await ImportAsync(services, Header + first, "2026-1");
        await using var context = Fixture.CreateContext();
        var ports = context.GeoPlaces.AsNoTracking().Where(p => p.PathSegment == "CNSHA" || p.PathSegment == "CNNGB");
        await context.GeoPlaces.Where(p => p.PathSegment == "CNSHA").ExecuteUpdateAsync(s => s.SetProperty(p => p.StatusId, (byte)PlaceStatus.Inactive.Id));

        var id = await UploadAsync(services, Header + first + second, "2026-2");
        await services.GetRequiredService<GeoImportProcessor>().ProcessNextAsync(CancellationToken.None);
        await ApproveAsync(id, isStale: false);
        await SetCountryAsync(PlaceStatus.Inactive);
        try
        {
            await services.GetRequiredService<GeoImportProcessor>().ProcessNextAsync(CancellationToken.None);
            var diffs = await context.ImportDiffs.AsNoTracking().Where(d => d.ImportId == id).ToListAsync();
            diffs.Should().HaveCount(2).And.OnlyContain(d => d.ApplyStatusId == DiffApplyStatus.Failed.Id && d.ApplyError!.Contains("MDM"));
            (await context.ImportBatches.AsNoTracking().SingleAsync(b => b.Id == id)).Should()
                .Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.AppliedWithErrors.Id && b.AppliedCount == 0 && b.FailedCount == 2);
            (await ports.ToListAsync()).Should().ContainSingle().Which.StatusId.Should().Be((byte)PlaceStatus.Inactive.Id);

            // Otro contenido: el mismo archivo no se sube dos veces.
            var later = await UploadAsync(services, Header + first + second + ",CN,TAO,Qingdao,Qingdao,SD,AI,1-------,0401,,,\n", "2026-3");
            await services.GetRequiredService<GeoImportProcessor>().ProcessNextAsync(CancellationToken.None);
            (await context.ImportBatches.AsNoTracking().SingleAsync(b => b.Id == later)).Should()
                .Match<ImportBatchRecord>(b => b.AddedCount == 0 && b.ChangedCount == 0 && b.ErrorCount == 1);
        }
        finally
        {
            await SetCountryAsync(PlaceStatus.Active);
        }

        async Task SetCountryAsync(PlaceStatus status)
        {
            await context.GeoPlaces.Where(p => p.Path == "CN").ExecuteUpdateAsync(s => s.SetProperty(p => p.StatusId, (byte)status.Id));
            await context.Countries.Where(c => c.Alpha2 == "CN").ExecuteUpdateAsync(s => s.SetProperty(c => c.StatusId, (byte)status.Id));
        }
    }

    /// <summary>D-117: cuando UNECE publica un puerto que se registró a mano, es el mismo lugar y su nombre se corrige; no aparece otro.</summary>
    [Fact]
    public async Task Un_puerto_registrado_a_mano_pasa_a_ser_de_UNECE_cuando_lo_publica()
    {
        RequireSqlServer();
        Guid id;
        await using (var context = Fixture.CreateContext())
        {
            await using var repository = new GeoPlaceRepository(context);
            var country = await context.OfficialCodes.Where(c => c.Value == "BR" && c.Scheme.Code == "ISO-3166-1-A2").Select(c => c.GeoPlaceId).SingleAsync();
            var source = new SourceCitation("UNECE", null);
            var port = new NewPort("BRVIX", "Vitória", new TradeData([TradeFunction.Seaport], UneceStatus.Rq) { StatusDate = Today }) { PlainName = "Vitoria", Source = source };
            var place = GeoPlace.RegisterPort(port, await repository.GetParentAsync(country, CancellationToken.None)).Value;
            id = place.State.Id;
            await repository.AddAsync(place, "ana", CancellationToken.None);
            await context.SaveChangesAsync();
        }

        await using var services = Services();
        (await ImportAsync(services, Header + ",BR,VIX,Porto de Vitória,Porto de Vitoria,ES,AI,1-------,0401,,,\n", "2026-9")).StatusId.Should().Be((byte)ImportStatus.Applied.Id);

        await using var after = Fixture.CreateContext();
        var row = await after.GeoPlaces.AsNoTracking().Include(p => p.Names).SingleAsync(p => p.Id == id);
        row.Should().Match<GeoPlaceRecord>(p => p.TradeOriginId == TradeOrigin.Unece.Id && p.Path == "BR/BRVIX" && p.Version == 2 && p.OfficialName == "Porto de Vitória");
        row.Names.Should().ContainSingle(n => n.KindId == PlaceNameKind.Official.Id && n.ValidTo == null, "el nombre anterior vence");
    }

    [Fact]
    public async Task Un_puerto_que_UNECE_deja_sin_aprobar_o_sin_estado_cambia_de_estado_y_deja_de_servir_en_documentos()
    {
        RequireSqlServer();
        await using var services = Services();
        const string Before = ",AR,ROS,Rosario,Rosario,S,AI,1-------,0401,,,\n,AR,SNS,San Nicolas,San Nicolas,B,AI,1-------,0401,,,\n";
        const string After = ",AR,ROS,Rosario,Rosario,S,RR,1-------,0401,,,\n,AR,SNS,San Nicolas,San Nicolas,B,,1-------,0401,,,\n"
            + ",AR,CMP,Campana,Campana,B,QQ,1-------,0401,,,\n,AR,ZAE,Zarate,Zarate,B,UR,1-------,0401,,,\n";
        await ImportAsync(services, Header + Before, "2026-1");

        var batch = await ImportAsync(services, Header + After, "2026-2");

        batch.Should().Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.Applied.Id && b.AddedCount == 2 && b.ChangedCount == 2 && b.AppliedCount == 4);
        await using var context = Fixture.CreateContext();
        var store = new TradeLocationReadStore(context);
        var filter = new TradeLocationFilter(Today) { CountryCode = "AR" };
        var all = await store.SearchAsync(filter, new StoreSlice<PlacePosition>(null, 10), CancellationToken.None);
        all.Items.Select(p => (p.TradeLocation!.UnLocode, p.TradeLocation.UneceStatus)).Should().Equal(("ARCMP", "QQ"), ("ARROS", "RR"), ("ARSNS", null), ("ARZAE", "UR"));
        all.Items.Should().OnlyContain(p => !p.TradeLocation!.UsableInTradeDocuments);
        (await store.SearchAsync(filter with { IsUsable = false }, new StoreSlice<PlacePosition>(null, 10), CancellationToken.None)).Items.Should().HaveCount(4, "el filtro en SQL dice lo mismo, también sin estado");
        (await store.SearchAsync(filter with { IsUsable = true }, new StoreSlice<PlacePosition>(null, 10), CancellationToken.None)).Items.Should().BeEmpty();
        (await store.SearchAsync(filter with { UneceStatus = UneceStatus.Rr }, new StoreSlice<PlacePosition>(null, 10), CancellationToken.None)).Items.Should().ContainSingle();

        var key = all.Items.Single(p => p.TradeLocation!.UnLocode == "ARSNS").Node.Self.Id.ToString();
        var payloads = await context.OutboxMessages.IgnoreQueryFilters().AsNoTracking().Where(m => m.Key == key).OrderBy(m => m.Position).Select(m => m.Payload).ToListAsync();
        payloads[^1].Should().Contain("\"uneceStatus\":null").And.Contain("\"usableInTradeDocuments\":false");
    }

    /// <summary>D-126: el lote de un archivo repetido trae solo lo que quedó fuera, y no toca lo que se corrigió después de la primera carga.</summary>
    [Fact]
    public async Task Un_archivo_repetido_trae_solo_lo_que_quedo_fuera_y_conserva_lo_corregido_a_mano()
    {
        RequireSqlServer();
        await using var services = Services();
        await using var context = Fixture.CreateContext();
        const string Csv = Header + ",BO,LPB,La Paz,La Paz,L,AI,1-------,0401,,,\n,BO,SRE,Sucre,Sucre,H,AI,1-------,0401,,,\n"
            + ",BO,ZRR,Rechazado,Rechazado,L,RR,1-------,0401,,,\n,BO,ZZS,Sin estado,Sin estado,L,,1-------,0401,,,\n"
            + ",SR,PBM,Paramaribo,Paramaribo,PM,AI,1-------,0401,,,\n,SR,NIC,Nickerie,Nickerie,NI,AI,1-------,0401,,,\n";

        // La primera carga, como la dejó la versión que no leía esos estados: sus líneas quedan anotadas como error.
        var first = await UploadAsync(services, Csv, "2025-1");
        var processor = services.GetRequiredService<GeoImportProcessor>();
        await processor.ProcessNextAsync(CancellationToken.None);
        await context.ImportDiffs.Where(d => d.ImportId == first && (d.CodeValue == "BOZRR" || d.CodeValue == "BOZZS")).ExecuteUpdateAsync(s => s
            .SetProperty(d => d.KindId, (byte)DiffKind.Error.Id).SetProperty(d => d.ApplyStatusId, (byte)DiffApplyStatus.Skipped.Id)
            .SetProperty(d => d.After, (string?)null).SetProperty(d => d.Published, (string?)null).SetProperty(d => d.ApplyError, "MDM no conoce el estado UNECE."));
        await ApproveAsync(first, isStale: false);
        await processor.ProcessNextAsync(CancellationToken.None);
        (await context.GeoPlaces.AsNoTracking().Where(p => p.PathSegment.StartsWith("BO") && p.Depth == 1).Select(p => p.PathSegment).ToListAsync()).Should().BeEquivalentTo("BOLPB", "BOSRE");

        // Alguien corrige uno a mano, y MDM ya tiene el país que faltaba.
        await context.GeoPlaces.Where(p => p.PathSegment == "BOLPB")
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.IataCode, "LPB").SetProperty(p => p.UneceStatusId, (byte)UneceStatus.Rl.Id).SetProperty(p => p.Version, p => p.Version + 1));
        await RegisterCountryAsync(new NewCountry("SR", "SUR", "740", new NewPlace("Surinam", "es") { Source = new SourceCitation("ISO", null) }));

        var second = await ImportAsync(services, Csv, "2025-1");

        second.Should().Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.Applied.Id && b.AddedCount == 4 && b.ChangedCount == 0 && b.RemovedCount == 0 && b.ErrorCount == 0);
        (await context.ImportDiffs.AsNoTracking().Where(d => d.ImportId == second.Id).OrderBy(d => d.LineNumber).Select(d => d.CodeValue).ToListAsync())
            .Should().Equal("BOZRR", "BOZZS", "SRPBM", "SRNIC");
        (await context.GeoPlaces.AsNoTracking().SingleAsync(p => p.PathSegment == "BOLPB"))
            .Should().Match<GeoPlaceRecord>(p => p.IataCode == "LPB" && p.UneceStatusId == UneceStatus.Rl.Id && p.Version == 2, "la corrección se conserva");
        (await context.GeoPlaces.AsNoTracking().Where(p => p.PathSegment == "BOZRR" || p.PathSegment == "BOZZS").OrderBy(p => p.PathSegment).Select(p => p.UneceStatusId).ToListAsync())
            .Should().Equal((byte)UneceStatus.Rr.Id, null);
    }

    /// <summary>D-126: lo que una carga acotada a un país no miró no consta como cargado.</summary>
    [Fact]
    public async Task Un_archivo_cargado_solo_para_un_pais_trae_despues_los_demas()
    {
        RequireSqlServer();
        await using var services = Services();
        await using var context = Fixture.CreateContext();
        await RegisterCountryAsync(new NewCountry("PY", "PRY", "600", new NewPlace("Paraguay", "es") { Source = new SourceCitation("ISO", null) }));
        await RegisterCountryAsync(new NewCountry("GY", "GUY", "328", new NewPlace("Guyana", "es") { Source = new SourceCitation("ISO", null) }));
        const string Asuncion = ",PY,ASU,Asuncion,Asuncion,,AI,1-------,0401,,,\n";
        const string Whole = Header + Asuncion + ",GY,GEO,Georgetown,Georgetown,DE,AI,1-------,0401,,,\n";
        const string Other = Header + Asuncion + ",GY,LIN,Linden,Linden,UD,AI,1-------,0401,,,\n";
        Task<List<string?>> DiffsAsync(ImportBatchRecord batch) =>
            context.ImportDiffs.AsNoTracking().Where(d => d.ImportId == batch.Id).OrderBy(d => d.LineNumber).Select(d => d.CodeValue).ToListAsync();

        (await DiffsAsync(await ImportAsync(services, Whole, "2026-1", "PY"))).Should().Equal("PYASU");
        (await DiffsAsync(await ImportAsync(services, Whole, "2026-1"))).Should().Equal("GYGEO");

        // Otra parte de la misma edición, ahora acotada las dos veces.
        (await DiffsAsync(await ImportAsync(services, Other, "2026-1", "PY"))).Should().BeEmpty();
        (await DiffsAsync(await ImportAsync(services, Other, "2026-1", "GY"))).Should().Equal("GYLIN");
        (await context.GeoPlaces.AsNoTracking().Where(p => p.PathSegment == "GYGEO" || p.PathSegment == "GYLIN").ToListAsync())
            .Should().HaveCount(2).And.OnlyContain(p => p.StatusId == PlaceStatus.Active.Id);
    }

    /// <summary>G-818: el reintento trae solo las filas que fallaron; una vez cargadas, o con una edición posterior, ya no traería nada.</summary>
    [Fact]
    public async Task Un_archivo_repetido_trae_las_filas_que_fallaron_al_aplicarse_y_no_pisa_una_edicion_posterior()
    {
        RequireSqlServer();
        await using var services = Services();
        await using var context = Fixture.CreateContext();
        var processor = services.GetRequiredService<GeoImportProcessor>();
        await RegisterCountryAsync(new NewCountry("GT", "GTM", "320", new NewPlace("Guatemala", "es") { Source = new SourceCitation("ISO", null) }));
        await ImportAsync(services, Header + ",GT,PRQ,Puerto Quetzal,Puerto Quetzal,ES,AI,1-------,0401,,,\n,GT,STC,Santo Tomas,Santo Tomas,IZ,AI,1-------,0401,,,\n", "2026-1");
        const string Csv = Header + ",GT,PRQ,Puerto Quetzal,Puerto Quetzal,ES,AI,1--4----,0401,,,\n,GT,PBR,Puerto Barrios,Puerto Barrios,IZ,AI,1-------,0401,,,\n";

        // Puerto Quetzal cambia entre la aprobación y la aplicación, y la baja de Santo Tomás también choca: fallan las dos; Puerto Barrios entra.
        var first = await UploadAsync(services, Csv, "2026-2");
        await processor.ProcessNextAsync(CancellationToken.None);
        await ApproveAsync(first, isStale: false);
        await context.GeoPlaces.Where(p => p.PathSegment == "GTPRQ" || p.PathSegment == "GTSTC").ExecuteUpdateAsync(s => s.SetProperty(p => p.Version, p => p.Version + 1));
        await processor.ProcessNextAsync(CancellationToken.None);
        (await context.ImportBatches.AsNoTracking().SingleAsync(b => b.Id == first)).Should()
            .Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.AppliedWithErrors.Id && b.AppliedCount == 1 && b.FailedCount == 2);
        (await BringsSomethingNewAsync(Csv)).Should().BeTrue();

        // Antes de reintentar, alguien corrige a mano lo que sí se cargó.
        await context.GeoPlaces.Where(p => p.PathSegment == "GTPBR").ExecuteUpdateAsync(s => s.SetProperty(p => p.IataCode, "PBR").SetProperty(p => p.Version, p => p.Version + 1));
        var retry = await UploadAsync(services, Csv, "2026-2");
        await processor.ProcessNextAsync(CancellationToken.None);
        (await context.ImportDiffs.AsNoTracking().Where(d => d.ImportId == retry).Select(d => new { d.CodeValue, d.KindId, d.RequiresDecision }).ToListAsync())
            .Should().ContainSingle("lo aplicado no vuelve, y una baja no se propone")
            .Which.Should().Be(new { CodeValue = (string?)"GTPRQ", KindId = (byte)DiffKind.Changed.Id, RequiresDecision = true }, "falló, aunque solo cambien sus funciones");

        // Una edición posterior aprobada mientras tanto deja el reintento desactualizado, y el archivo ya no se admite.
        await ImportLaterAsync(Header + ",GT,PRQ,Puerto Quetzal,Puerto Quetzal,ES,AI,1---5---,0401,,,\n,GT,PBR,Puerto Barrios,Puerto Barrios,IZ,AI,1-------,0401,,,\n");
        (await new GeoImportRepository(context, TimeProvider.System).IsStaleAsync(retry, CancellationToken.None)).Should().BeTrue();
        await context.ImportBatches.Where(b => b.Id == retry).ExecuteUpdateAsync(s => s.SetProperty(b => b.StatusId, (byte)ImportStatus.Rejected.Id));
        (await BringsSomethingNewAsync(Csv)).Should().BeFalse("cargar la anterior encima devolvería datos viejos");

        // Sin esa edición, el reintento se aplica y ya no queda nada.
        await context.ImportBatches.Where(b => b.SourceVersion == LaterVersion).ExecuteUpdateAsync(s => s.SetProperty(b => b.StatusId, (byte)ImportStatus.Rejected.Id));
        (await ImportAsync(services, Csv, "2026-2")).Should().Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.Applied.Id && b.ChangedCount == 1 && b.AddedCount == 0 && b.AppliedCount == 1);
        (await BringsSomethingNewAsync(Csv)).Should().BeFalse("el reintento ya lo cargó");

        async Task ImportLaterAsync(string csv)
        {
            var id = await UploadAsync(services, csv, LaterVersion);
            await context.ImportBatches.Where(b => b.Id == id).ExecuteUpdateAsync(s => s.SetProperty(b => b.DataCutoffDate, Today.AddMonths(6)));
            await processor.ProcessNextAsync(CancellationToken.None);
            await ApproveAsync(id, isStale: false);
            await processor.ProcessNextAsync(CancellationToken.None);
        }
    }

    private const string LaterVersion = "G-818-posterior";

    /// <summary>La pregunta de IM-02 para un archivo ya aplicado, con lo que hay en la base.</summary>
    private async Task<bool> BringsSomethingNewAsync(string csv)
    {
        await using var context = Fixture.CreateContext();
        var repository = new GeoImportRepository(context, TimeProvider.System);
        var content = UnLocodeFile.Read(Encoding.UTF8.GetBytes(csv));
        var earlier = await repository.ListEarlierAsync(UnLocode.Source, ImportFile.Create("unlocode.csv", Encoding.UTF8.GetBytes(csv)).Sha256, CancellationToken.None);
        var lines = RepeatedFile.LinesLeftOut(content, await EarlierUploads.LoadAsync(repository, earlier, CancellationToken.None));
        var ports = await repository.ListPortsAsync([.. content.Lines.Select(l => l.Code).OfType<string>()], CancellationToken.None);
        return RepeatedFile.BringsSomethingNew(content, new ImportScope(ports, await repository.ListActiveCountriesAsync(CancellationToken.None), null) { OnlyLines = lines });
    }

    /// <summary>G-797 (6): bajo una división desactivada se anota como error al comparar; al reactivarla, el mismo archivo lo trae.</summary>
    [Fact]
    public async Task Un_puerto_desactivado_bajo_una_division_desactivada_no_sale_como_cambio_hasta_que_se_reactiva()
    {
        RequireSqlServer();
        await using var services = Services();
        await using var context = Fixture.CreateContext();
        await RegisterCountryAsync(new NewCountry("VE", "VEN", "862", new NewPlace("Venezuela", "es") { Source = new SourceCitation("ISO", null) }));
        const string First = Header + ",VE,LAG,La Guaira,La Guaira,X,AI,1-------,0401,,,\n";
        const string Second = First + ",VE,PBL,Puerto Cabello,Puerto Cabello,G,AI,1-------,0401,,,\n";
        await ImportAsync(services, First, "2026-1");
        var division = await AddLocalityAsync("VE");
        await context.GeoPlaces.Where(p => p.PathSegment == "VELAG").ExecuteUpdateAsync(s => s.SetProperty(p => p.ParentId, division).SetProperty(p => p.StatusId, (byte)PlaceStatus.Inactive.Id));
        await SetStatusAsync(context, division, PlaceStatus.Inactive);

        (await ImportAsync(services, Second, "2026-2")).Should()
            .Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.Applied.Id && b.AddedCount == 1 && b.ChangedCount == 0 && b.ErrorCount == 1 && b.FailedCount == 0);
        (await BringsSomethingNewAsync(Second)).Should().BeFalse("la división sigue desactivada");

        await SetStatusAsync(context, division, PlaceStatus.Active);
        (await BringsSomethingNewAsync(Second)).Should().BeTrue();
        (await ImportAsync(services, Second, "2026-2")).Should()
            .Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.Applied.Id && b.AddedCount == 0 && b.ChangedCount == 1 && b.ErrorCount == 0 && b.AppliedCount == 1);
        (await context.GeoPlaces.AsNoTracking().SingleAsync(p => p.PathSegment == "VELAG")).StatusId.Should().Be((byte)PlaceStatus.Active.Id);
    }

    /// <summary>G-797 (1): un tramo espera a quien está cambiando lugares a mano, y comprueba después lo que dejó.</summary>
    [Fact]
    public async Task Un_lote_espera_a_que_termine_un_cambio_a_mano_y_no_carga_bajo_lo_que_desactivo()
    {
        RequireSqlServer();
        await using var services = Services();
        await using var context = Fixture.CreateContext();
        var processor = services.GetRequiredService<GeoImportProcessor>();
        await RegisterCountryAsync(new NewCountry("CR", "CRI", "188", new NewPlace("Costa Rica", "es") { Source = new SourceCitation("ISO", null) }));
        var id = await UploadAsync(services, Header + ",CR,LIO,Puerto Limon,Puerto Limon,L,AI,1-------,0401,,,\n", "2026-1");
        await processor.ProcessNextAsync(CancellationToken.None);
        await ApproveAsync(id, isStale: false);

        await using var manual = Fixture.CreateContext();
        var turn = await SessionLock.WaitAsync(manual, SessionLock.PlaceTree, CancellationToken.None);
        Task<bool> applying;
        try
        {
            applying = Task.Run(() => processor.ProcessNextAsync(CancellationToken.None));
            await UntilTurnIsAwaitedAsync(applying);
            await manual.GeoPlaces.Where(p => p.Path == "CR").ExecuteUpdateAsync(s => s.SetProperty(p => p.StatusId, (byte)PlaceStatus.Inactive.Id));
            await manual.Countries.Where(c => c.Alpha2 == "CR").ExecuteUpdateAsync(s => s.SetProperty(c => c.StatusId, (byte)PlaceStatus.Inactive.Id));
        }
        finally
        {
            await turn.DisposeAsync();
        }

        (await applying).Should().BeTrue();
        (await context.ImportBatches.AsNoTracking().SingleAsync(b => b.Id == id)).Should()
            .Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.AppliedWithErrors.Id && b.AppliedCount == 0 && b.FailedCount == 1);
        (await context.GeoPlaces.AsNoTracking().AnyAsync(p => p.PathSegment == "CRLIO")).Should().BeFalse();
        await using var free = await SessionLock.TryAcquireAsync(manual, SessionLock.PlaceTree, CancellationToken.None);
        free.Should().NotBeNull("el turno se suelta al terminar el tramo");
    }

    /// <summary>D-130, D-131: un tramo que agota su espera no pierde nada; el lote sigue donde iba en la vuelta siguiente.</summary>
    [Fact]
    public async Task Un_lote_que_no_consigue_su_turno_a_tiempo_sigue_despues_donde_iba()
    {
        RequireSqlServer();
        await using var services = Services();
        await using var context = Fixture.CreateContext();
        var processor = services.GetRequiredService<GeoImportProcessor>();
        await RegisterCountryAsync(new NewCountry("HN", "HND", "340", new NewPlace("Honduras", "es") { Source = new SourceCitation("ISO", null) }));
        var id = await UploadAsync(services, Header + ",HN,PCR,Puerto Cortes,Puerto Cortes,CR,AI,1-------,0401,,,\n", "2026-1");
        await processor.ProcessNextAsync(CancellationToken.None);
        await ApproveAsync(id, isStale: false);

        await using var manual = Fixture.CreateContext();
        await using (await SessionLock.WaitAsync(manual, SessionLock.PlaceTree, CancellationToken.None))
        {
            await FluentActions.Awaiting(() => processor.ProcessNextAsync(CancellationToken.None)).Should().ThrowAsync<TurnTimeoutException>();
        }

        (await context.ImportBatches.AsNoTracking().SingleAsync(b => b.Id == id)).Should()
            .Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.Applying.Id && b.AppliedCount == 0 && b.FailedCount == 0);
        (await processor.ProcessNextAsync(CancellationToken.None)).Should().BeTrue();
        (await context.ImportBatches.AsNoTracking().SingleAsync(b => b.Id == id)).Should()
            .Match<ImportBatchRecord>(b => b.StatusId == ImportStatus.Applied.Id && b.AppliedCount == 1 && b.FailedCount == 0);
    }

    /// <summary>Hasta que el motor tiene a alguien esperando un bloqueo con nombre; si no llega a verse, falla diciéndolo.</summary>
    private async Task UntilTurnIsAwaitedAsync(Task applying)
    {
        await using var observer = Fixture.CreateContext();
        for (var i = 0; i < 500 && !applying.IsCompleted; i++)
        {
            var waiting = await observer.Database
                .SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM sys.dm_tran_locks WHERE resource_type = 'APPLICATION' AND request_status = 'WAIT' AND resource_database_id = DB_ID()").SingleAsync();
            if (waiting > 0)
            {
                return;
            }

            await Task.Delay(20);
        }

        throw new InvalidOperationException($"La importación no llegó a esperar el turno; quedó en {applying.Status}.");
    }

    /// <summary>Un lugar que puede contener al puerto: una localidad del país, que no pide escalera de divisiones.</summary>
    private async Task<Guid> AddLocalityAsync(string country)
    {
        await using var context = Fixture.CreateContext();
        await using var repository = new GeoPlaceRepository(context);
        var id = await context.Countries.Where(c => c.Alpha2 == country).Select(c => c.Id).SingleAsync();
        var parent = await repository.GetParentAsync(id, CancellationToken.None);
        var place = GeoPlace.RegisterLocality(new NewPlace("Litoral", "es") { Source = new SourceCitation("ISO", null) }, parent, new SiblingFacts(false, [])).Value;
        await repository.AddAsync(place, "ana", CancellationToken.None);
        await context.SaveChangesAsync();
        return place.State.Id;
    }

    private static Task SetStatusAsync(MdmDbContext context, Guid place, PlaceStatus status) =>
        context.GeoPlaces.Where(p => p.Id == place).ExecuteUpdateAsync(s => s.SetProperty(p => p.StatusId, (byte)status.Id));

    private async Task RegisterCountryAsync(NewCountry country)
    {
        await using var context = Fixture.CreateContext();
        await using var repository = new GeoPlaceRepository(context);
        await repository.AddAsync(GeoPlace.RegisterCountry(country), "ana", CancellationToken.None);
        await context.SaveChangesAsync();
    }

    [Fact]
    public async Task Si_Kafka_falla_el_mensaje_espera_con_su_error_y_otra_replica_no_barre_a_la_vez()
    {
        RequireSqlServer();
        await RegisterLocationAsync(null);
        await using var services = Services();
        var dispatcher = Dispatcher(services, new BrokenPublisher());

        await using (var busy = Fixture.CreateContext())
        {
            await using var turn = await SessionLock.TryAcquireAsync(busy, SessionLock.Outbox, CancellationToken.None);
            turn.Should().NotBeNull();
            (await dispatcher.DispatchOnceAsync(CancellationToken.None)).Should().Be(0);
            (await FirstPendingAsync()).Attempts.Should().Be(0, "la otra réplica tiene el turno");
        }

        (await dispatcher.DispatchOnceAsync(CancellationToken.None)).Should().Be(0);
        (await FirstPendingAsync()).Should().Match<OutboxMessageRecord>(m => m.Attempts == 1 && m.LastError == "Kafka caído");
    }

    [Fact]
    public async Task Si_el_outbox_no_se_vacia_avisa_una_vez_por_plazo_y_calla_cuando_se_vacia()
    {
        RequireSqlServer();
        await RegisterLocationAsync(null);
        await using var services = Services();
        var (clock, log) = (new ManualClock(DateTimeOffset.UtcNow.AddMinutes(1)), new ErrorLog());
        var options = Options.Create(new KafkaOptions { BootstrapServers = "sin-uso:9092", StalledAfter = TimeSpan.FromDays(1) });
        using var dispatcher = new OutboxDispatcher(
            services.GetRequiredService<IServiceScopeFactory>(), new AcceptingPublisher(), new OutboxDispatcherSettings(options, clock, log));

        await dispatcher.WarnIfStalledAsync(CancellationToken.None);
        log.Errors.Should().BeEmpty("todavía está dentro del plazo");

        clock.Now += TimeSpan.FromDays(2);
        await dispatcher.WarnIfStalledAsync(CancellationToken.None);
        clock.Now += TimeSpan.FromHours(23);
        await dispatcher.WarnIfStalledAsync(CancellationToken.None);
        log.Errors.Should().ContainSingle().Which.Should().StartWith("El outbox no se vacía");

        clock.Now += TimeSpan.FromHours(2);
        await dispatcher.WarnIfStalledAsync(CancellationToken.None);
        log.Errors.Should().HaveCount(2);

        await DrainAsync(dispatcher);
        clock.Now += TimeSpan.FromDays(2);
        await dispatcher.WarnIfStalledAsync(CancellationToken.None);
        log.Errors.Should().HaveCount(2, "ya no queda nada esperando");
    }

    [Fact]
    public async Task Un_flujo_desconocido_queda_pendiente_sin_frenar_a_los_demas_y_se_avisa_una_vez()
    {
        RequireSqlServer();
        await using var services = Services();
        var (clock, log) = (new ManualClock(DateTimeOffset.UtcNow), new EventLog());
        var options = Options.Create(new KafkaOptions { BootstrapServers = "sin-uso:9092", BatchSize = 1, StalledAfter = TimeSpan.FromDays(1) });
        using var dispatcher = new OutboxDispatcher(
            services.GetRequiredService<IServiceScopeFactory>(), new AcceptingPublisher(), new OutboxDispatcherSettings(options, clock, log));
        await DrainAsync(dispatcher);

        // Dos mensajes de una versión más nueva, delante del conocido: más que un barrido entero.
        var eventIds = new[] { Guid.NewGuid(), Guid.NewGuid() };
        await using var context = Fixture.CreateContext();
        foreach (var id in eventIds)
        {
            context.OutboxMessages.Add(new OutboxMessageRecord { EventId = id, Stream = "futuro", Type = "mdm.futuro.state", Key = id.ToString(), OccurredAt = clock.Now });
            await context.SaveChangesAsync();
        }

        try
        {
            var location = (await RegisterLocationAsync(null)).ToString();
            (await dispatcher.DispatchOnceAsync(CancellationToken.None)).Should().Be(1);
            (await dispatcher.DispatchOnceAsync(CancellationToken.None)).Should().Be(0);

            (await context.OutboxMessages.IgnoreQueryFilters().AsNoTracking().Where(m => m.Key == location).ToListAsync()).Should().OnlyContain(m => m.PublishedAt != null);
            (await context.OutboxMessages.IgnoreQueryFilters().AsNoTracking().Where(m => eventIds.Contains(m.EventId)).ToListAsync())
                .Should().HaveCount(2).And.OnlyContain(m => m.PublishedAt == null && m.Attempts == 0 && m.LastError == null);

            await dispatcher.WarnIfUnknownAsync(CancellationToken.None);
            clock.Now += TimeSpan.FromDays(2);
            await dispatcher.WarnIfUnknownAsync(CancellationToken.None);
            log.Names.Should().Equal("outbox.unknown_stream");

            await dispatcher.WarnIfStalledAsync(CancellationToken.None);
            log.Names.Should().ContainSingle("lo que esta versión no publica no cuenta como atasco");
        }
        finally
        {
            await context.OutboxMessages.IgnoreQueryFilters().Where(m => eventIds.Contains(m.EventId)).ExecuteDeleteAsync();
        }
    }

    private ServiceProvider Services() => new ServiceCollection()
        .AddDbContext<MdmDbContext>(o => o.UseSqlServer(Fixture.ConnectionString))
        .AddLogging()
        .AddSingleton(TimeProvider.System)
        .AddSingleton<GeoImportProcessor>()
        .BuildServiceProvider();

    private IOptions<KafkaOptions> KafkaSettings() => Options.Create(new KafkaOptions
    {
        BootstrapServers = _kafka?.GetBootstrapAddress(),
        PlaceStateTopic = PlaceTopic,
        LocationStateTopic = LocationTopic,
        ServiceStateTopic = ServiceTopic,
    });

    private OutboxDispatcher Dispatcher(ServiceProvider services, IOutboxPublisher publisher) => new(
        services.GetRequiredService<IServiceScopeFactory>(), publisher, new OutboxDispatcherSettings(KafkaSettings(), TimeProvider.System, NullLoggerFactory.Instance));

    private static async Task DrainAsync(OutboxDispatcher dispatcher)
    {
        while (await dispatcher.DispatchOnceAsync(CancellationToken.None) > 0)
        {
            // Hasta vaciar el outbox.
        }
    }

    private async Task<OutboxMessageRecord> FirstPendingAsync()
    {
        await using var context = Fixture.CreateContext();
        return await context.OutboxMessages.IgnoreQueryFilters().AsNoTracking().Where(m => m.PublishedAt == null).OrderBy(m => m.Position).FirstAsync();
    }

    private async Task<int> CountPlacesAsync()
    {
        await using var context = Fixture.CreateContext();
        return await context.GeoPlaces.CountAsync();
    }

    /// <summary>Sube, compara, acepta todo lo que pide decisión, aprueba con otra persona y aplica.</summary>
#pragma warning disable S107 // El archivo, su edición y, si se acota, su país.
    private async Task<ImportBatchRecord> ImportAsync(ServiceProvider services, string csv, string version, string? country = null)
#pragma warning restore S107
    {
        var id = await UploadAsync(services, csv, version, country);
        var processor = services.GetRequiredService<GeoImportProcessor>();
        (await processor.ProcessNextAsync(CancellationToken.None)).Should().BeTrue();
        await ApproveAsync(id, isStale: false);
        (await processor.ProcessNextAsync(CancellationToken.None)).Should().BeTrue();
        await using var context = Fixture.CreateContext();
        return await context.ImportBatches.AsNoTracking().SingleAsync(b => b.Id == id);
    }

#pragma warning disable S107 // El archivo, su edición y, si se acota, su país.
    private async Task<Guid> UploadAsync(ServiceProvider services, string csv, string version, string? country = null)
#pragma warning restore S107
    {
        // Los lotes de otras pruebas ya terminaron: el siguiente que se trabaja es este.
        (await services.GetRequiredService<GeoImportProcessor>().ProcessNextAsync(CancellationToken.None)).Should().BeFalse();
        var content = Encoding.UTF8.GetBytes(csv);
        var upload = new ImportUpload(UnLocode.Source, version, Today)
        {
            Format = ImportFormat.UnlocodeCsv,
            CountryCode = country,
            File = ImportFile.Create("unlocode.csv", content),
        };
        var import = GeoImport.Upload(upload, ActorId.Create("quien-sube")).Value;
        await using var context = Fixture.CreateContext();
        await new GeoImportRepository(context, TimeProvider.System).AddAsync(import, CancellationToken.None);
        await context.SaveChangesAsync();
        return import.ImportId;
    }

    private async Task ApproveAsync(Guid id, bool isStale)
    {
        await using var context = Fixture.CreateContext();
        var repository = new GeoImportRepository(context, TimeProvider.System);
        var import = (await repository.GetAsync(id, CancellationToken.None))!;
        var sensitive = await context.ImportDiffs.Where(d => d.ImportId == id && d.RequiresDecision).Select(d => d.Id).ToListAsync();
        if (sensitive.Count > 0)
        {
            var resolved = await repository.DecideAsync(new DiffDecisionBatch(id, [.. sensitive.Select(d => new DiffDecisionInput(d, DiffDecision.Accept))], "quien-aprueba"), CancellationToken.None);
            import.RecordDecisions(resolved!.Value).IsSuccess.Should().BeTrue();
        }

        import.Approve(new ImportResolution("quien-aprueba", DateTimeOffset.UtcNow, null), isStale).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(import, CancellationToken.None);
        await context.SaveChangesAsync();
    }

    private async Task<Guid> RegisterLocationAsync(Guid? place)
    {
        await using var context = Fixture.CreateContext(Tenant);
        var repository = new LocationRepository(context);
        var data = new LocationData("Patio", "CONTAINER_YARD", "PE") { Lines = new AddressLines("Av. Gambetta 1"), Validity = new Validity(Today, null) };
        var location = Location.Register(Code.Create(Unique + "L"), data, new LocationOperation(Actor, Today, await repository.GetCatalogsAsync(), new LocationFacts())).Value;
        await repository.AddAsync(location);
        if (place is { } id)
        {
            context.ChangeTracker.Entries<LocationRecord>().Single().Entity.GeoPlaceId = id;
        }

        await context.SaveChangesAsync();
        return location.LocationId;
    }

    private async Task CorrectLocationAsync(Guid id)
    {
        await using var context = Fixture.CreateContext(Tenant);
        var row = await context.Locations.Include(l => l.Identifiers).SingleAsync(l => l.Id == id);
        (row.Name, row.Version) = ("Patio corregido", row.Version + 1);
        await context.SaveChangesAsync();
    }

    private async Task EraseTenantAsync()
    {
        await using var context = Fixture.CreateContext(Tenant);
        await ProcesoDeBorrado.EraseAsync(context, new TenantErasure(Tenant, null));
    }

    /// <summary>La copia tiene de cada lugar lo mismo que la base.</summary>
    private async Task ShouldMatchAsync(OtherSystem other)
    {
        await using var context = Fixture.CreateContext();
        var rows = await context.GeoPlaces.AsNoTracking().Select(p => new { p.Id, p.Version, p.OfficialName, p.Path }).ToListAsync();
        rows.Should().OnlyContain(r =>
            other.Places[r.Id].GetProperty("sequence").GetInt64() == r.Version
            && other.Places[r.Id].GetProperty("officialName").GetString() == r.OfficialName
            && other.Places[r.Id].GetProperty("path").GetString() == r.Path);
    }

    private sealed class BrokenPublisher : IOutboxPublisher
    {
        public Task<PublishOutcome> PublishAsync(IReadOnlyList<OutboxMessageRecord> messages, CancellationToken ct) =>
            Task.FromResult(new PublishOutcome(0, new InvalidOperationException("Kafka caído")));
    }

    private sealed class AcceptingPublisher : IOutboxPublisher
    {
        public Task<PublishOutcome> PublishAsync(IReadOnlyList<OutboxMessageRecord> messages, CancellationToken ct) => Task.FromResult(new PublishOutcome(messages.Count, null));
    }

    private sealed class ManualClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;

        public override DateTimeOffset GetUtcNow() => Now;
    }

    /// <summary>Guarda el nombre de cada aviso o error que se registra.</summary>
    private sealed class EventLog : ILoggerFactory, ILogger
    {
        public List<string?> Names { get; } = [];

        public ILogger CreateLogger(string categoryName) => this;

        public void AddProvider(ILoggerProvider provider)
        {
            // Sin proveedores: solo se guarda.
        }

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Warning;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (IsEnabled(logLevel))
            {
                Names.Add(eventId.Name);
            }
        }

        public void Dispose()
        {
            // Nada que liberar.
        }
    }

    /// <summary>Guarda los errores que se registran.</summary>
    private sealed class ErrorLog : ILoggerFactory, ILogger
    {
        public List<string> Errors { get; } = [];

        public ILogger CreateLogger(string categoryName) => this;

        public void AddProvider(ILoggerProvider provider)
        {
            // Sin proveedores: solo se guarda.
        }

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => logLevel == LogLevel.Error;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (IsEnabled(logLevel))
            {
                Errors.Add(formatter(state, exception));
            }
        }

        public void Dispose()
        {
            // Nada que liberar.
        }
    }

    /// <summary>Otro sistema: solo conoce los topics y guarda el último estado de cada clave.</summary>
    private sealed class OtherSystem : IDisposable
    {
        private readonly string[] _topics;
        private readonly IConsumer<string, byte[]?> _consumer;

        public OtherSystem(string broker, string[] topics)
        {
            _topics = topics;
            _consumer = new ConsumerBuilder<string, byte[]?>(new ConsumerConfig
            {
                BootstrapServers = broker,
                GroupId = "otro-sistema",
                AutoOffsetReset = AutoOffsetReset.Earliest,
                EnableAutoCommit = false,
            }).Build();
        }

        public Dictionary<Guid, JsonElement> Places { get; } = [];

        public Dictionary<Guid, JsonElement> Locations { get; } = [];

        public Dictionary<Guid, JsonElement> Services { get; } = [];

        /// <summary>Cuántos mensajes cambiaron algo.</summary>
        public int Applied { get; private set; }

        public JsonElement PortByCode(string code) =>
            Places.Values.Single(p => p.TryGetProperty("tradeLocation", out var t) && t.ValueKind == JsonValueKind.Object && t.GetProperty("unLocode").GetString() == code);

        public IEnumerable<Guid> CompaniesOf(Guid service) => Services[service].GetProperty("usages").EnumerateArray()
            .SelectMany(u => u.GetProperty("assignments").EnumerateArray()).Select(a => a.GetProperty("partyMdmReferenceId").GetGuid());

        /// <summary>Lee hasta el final de cada topic, desde donde se quedó.</summary>
        public void CatchUp()
        {
            foreach (var topic in _topics)
            {
                CatchUp(new TopicPartition(topic, 0));
            }
        }

        private readonly Dictionary<TopicPartition, Offset> _next = [];

        private void CatchUp(TopicPartition partition)
        {
            var next = _next.GetValueOrDefault(partition, new Offset(0));
            var end = _consumer.QueryWatermarkOffsets(partition, TimeSpan.FromSeconds(10)).High;
            _consumer.Assign(new TopicPartitionOffset(partition, next));
            while (next < end)
            {
                var record = _consumer.Consume(TimeSpan.FromSeconds(20)) ?? throw new TimeoutException($"{partition}: faltan mensajes desde {next} hasta {end}.");
                Apply(CopyOf(record.Topic), record);
                next = record.Offset + 1;
            }

            _next[partition] = next;
        }

        private Dictionary<Guid, JsonElement> CopyOf(string topic) => topic switch
        {
            PlaceTopic => Places,
            LocationTopic => Locations,
            _ => Services,
        };

        private void Apply(Dictionary<Guid, JsonElement> copy, ConsumeResult<string, byte[]?> record)
        {
            var key = Guid.Parse(record.Message.Key);
            Encoding.UTF8.GetString(record.Message.Headers.GetLastBytes("ce_specversion")).Should().Be("1.0");
            if (record.Message.Value is not { } body)
            {
                Applied += copy.Remove(key) ? 1 : 0;
                return;
            }

            var state = JsonDocument.Parse(body).RootElement;
            if (!copy.TryGetValue(key, out var known) || known.GetProperty("sequence").GetInt64() < state.GetProperty("sequence").GetInt64())
            {
                copy[key] = state;
                Applied++;
            }
        }

        public void Dispose() => _consumer.Dispose();
    }
}

using System.Diagnostics;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.TaxCatalogs;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// El mantenimiento de los códigos tributarios (D-119) contra SQL Server real. La base se comparte y otras pruebas cuentan los del Perú y los de
/// Chile: aquí se usan los de Ecuador, y los de la carga inicial solo se tocan en una transacción que se deshace.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class CodigosTributariosTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateOnly Today = new(2026, 12, 31);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static TaxCatalogOperation Operation => new(Actor, new DateTimeOffset(2026, 12, 31, 15, 0, 0, TimeSpan.Zero));

    private static TaxCatalogKey KeyOf(string code) => new(TaxCatalogKind.DetractionCode, "EC", code);

    private static DetractionRate Rate(decimal percent, DateOnly from, DateOnly? to = null) => new(percent, new Validity(from, to));

    private static TaxCatalogEntry New(TaxCatalogKind kind, string code, string official) => TaxCatalogEntry.Register(
        new NewTaxCatalogEntry(kind, "EC", TaxCatalogCode.Create(code))
        {
            OfficialCode = OfficialTaxCode.Create(official),
            Name = Name.Create("Código de prueba"),
            Status = TaxCatalogStatus.Inactive,
            Rates = kind == TaxCatalogKind.DetractionCode
                ? RateSchedule.Create([Rate(10.25m, new(2026, 1, 1), new(2026, 6, 30)), Rate(8m, new(2026, 7, 1))])
                : RateSchedule.Empty,
        },
        Operation).Value;

    private async Task SaveNewAsync(TaxCatalogEntry entry)
    {
        await using var context = Fixture.CreateContext();
        await new TaxCatalogRepository(context).AddAsync(entry, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }

    private async Task ChangeAsync(TaxCatalogKey key, params DetractionRate[] rates)
    {
        await using var context = Fixture.CreateContext();
        var repository = new TaxCatalogRepository(context);
        var entry = (await repository.GetAsync(key, Ct))!;
        entry.Change(new TaxCatalogChange(Name.Create("Otro nombre"), TaxCatalogStatus.Active, RateSchedule.Create(rates)), Operation).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(entry, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }

    private async Task<DetractionCodeDto?> ReadAsync(string code, string country = "EC")
    {
        await using var context = Fixture.CreateContext();
        return await new ReferenceReadStore(context).GetDetractionCodeAsync((country, code), Today, Ct);
    }

    [Fact]
    public async Task Un_codigo_de_detraccion_se_guarda_con_sus_tramos_y_un_cambio_los_reemplaza()
    {
        RequireSqlServer();
        await SaveNewAsync(New(TaxCatalogKind.DetractionCode, "EC-A1", "A1"));
        var created = (await ReadAsync("EC-A1"))!;
        (created.IsActive, created.Version, created.Seeded, created.CreatedBy, created.UpdatedBy).Should().Be((false, 1, false, Actor.GetValue(), null));
        created.RatePercent.Should().Be(8m);
        (await ReadAsync("EC-A1", "PE")).Should().BeNull();

        // Uno cambia en su sitio, otro se va y otro llega.
        await ChangeAsync(KeyOf("EC-A1"), Rate(8.5m, new(2026, 7, 1), new(2026, 9, 30)), Rate(4m, new(2026, 10, 1)));

        var changed = (await ReadAsync("EC-A1"))!;
        changed.Rates.Should().Equal(new DetractionRateDto(8.5m, new(2026, 7, 1), new(2026, 9, 30)), new DetractionRateDto(4m, new(2026, 10, 1), null));
        (changed.RatePercent, changed.IsActive, changed.Version, changed.FirstActivatedBy).Should().Be((4m, true, 2, Actor.GetValue()));
        (changed.FirstActivatedAt, changed.CreatedAt).Should().Be((Operation.Now, created.CreatedAt));

        await ChangeAsync(KeyOf("EC-A1"));
        (await ReadAsync("EC-A1"))!.Rates.Should().BeEmpty();
    }

    [Fact]
    public async Task Un_tipo_de_afectacion_se_guarda_y_se_lee_por_su_pais_y_su_codigo()
    {
        RequireSqlServer();
        await SaveNewAsync(New(TaxCatalogKind.TaxAffectationType, "EC-B1", "B1"));
        await ChangeAsync(KeyOf("EC-B1") with { Kind = TaxCatalogKind.TaxAffectationType });

        await using var context = Fixture.CreateContext();
        var store = new ReferenceReadStore(context);
        var read = (await store.GetTaxAffectationTypeAsync("EC", "EC-B1", Ct))!;

        (read.Name, read.OfficialCode, read.IsActive, read.Version).Should().Be(("Otro nombre", "B1", true, 2));
        (await store.GetTaxAffectationTypeAsync("PE", "EC-B1", Ct)).Should().BeNull();
        (await store.GetTaxAffectationTypeAsync("EC", "ec-b1", Ct)).Should().BeNull();
    }

    [Fact]
    public async Task Cambiar_uno_de_la_carga_inicial_no_le_inventa_autor_ni_lo_da_por_contrastado()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        await using var transaction = await context.Database.BeginTransactionAsync(Ct);
        var repository = new TaxCatalogRepository(context);
        var entry = (await repository.GetAsync(new TaxCatalogKey(TaxCatalogKind.DetractionCode, "PE", "PE-037"), Ct))!;
        entry.Rates.Should().ContainSingle();

        entry.Deactivate(Operation).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(entry, Ct);
        await context.SaveChangesAsync(Ct);

        var read = (await new ReferenceReadStore(context).GetDetractionCodeAsync(("PE", "PE-037"), Today, Ct))!;
        (read.Seeded, read.IsActive, read.CreatedAt, read.CreatedBy, read.FirstActivatedAt).Should().Be((true, false, null, null, null));
        read.Rates.Should().ContainSingle().Which.RatePercent.Should().Be(12m);
        await transaction.RollbackAsync(Ct);
    }

    [Fact]
    public async Task El_motor_no_deja_repetir_el_codigo_ni_el_oficial_y_dos_cambios_a_la_vez_no_se_pisan()
    {
        RequireSqlServer();
        await SaveNewAsync(New(TaxCatalogKind.DetractionCode, "EC-C1", "C1"));
        await SaveNewAsync(New(TaxCatalogKind.TaxAffectationType, "EC-C1", "C1"));

        async Task RejectsAsync(TaxCatalogEntry entry, string constraint)
        {
            var save = () => SaveNewAsync(entry);
            (await save.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(constraint);
        }

        await RejectsAsync(New(TaxCatalogKind.DetractionCode, "EC-C1", "C2"), DuplicateKeyConflictException.DetractionCode);
        await RejectsAsync(New(TaxCatalogKind.DetractionCode, "EC-C2", "C1"), DuplicateKeyConflictException.DetractionOfficialCode);
        await RejectsAsync(New(TaxCatalogKind.TaxAffectationType, "EC-C1", "C2"), DuplicateKeyConflictException.TaxAffectationTypeCode);
        await RejectsAsync(New(TaxCatalogKind.TaxAffectationType, "EC-C2", "C1"), DuplicateKeyConflictException.TaxAffectationTypeOfficialCode);

        await using var context = Fixture.CreateContext();
        var repository = new TaxCatalogRepository(context);
        (await repository.OfficialCodeExistsAsync(New(TaxCatalogKind.DetractionCode, "EC-C2", "C1"), Ct)).Should().BeTrue();
        (await repository.OfficialCodeExistsAsync(New(TaxCatalogKind.DetractionCode, "EC-C2", "C2"), Ct)).Should().BeFalse();
        var mine = (await repository.GetAsync(KeyOf("EC-C1"), Ct))!;
        await ChangeAsync(KeyOf("EC-C1"), Rate(3m, new(2026, 1, 1)));
        mine.Activate(Operation).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(mine, Ct);

        var act = () => new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);

        await act.Should().ThrowAsync<ConcurrencyConflictException>();
    }

    /// <summary>Como lo guarda la aplicación: el código y su asiento, en la misma unidad de trabajo.</summary>
    private static async Task SaveAuditedAsync(MdmDbContext context, TaxCatalogEntry entry, AuditedChange change)
    {
        await new TaxCatalogRepository(context).UpdateAsync(entry, Ct);
        new SqlServerAuditTrail(context, TimeProvider.System).Append(new AuditEntry("detraction_code.changed", entry.EntryId, null, Actor.GetValue(), null) { Change = change });
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }

    private async Task WriteAsync(string code, Func<TaxCatalogEntry, Result> change)
    {
        await using var context = Fixture.CreateContext();
        var entry = (await new TaxCatalogRepository(context).GetAsync(KeyOf(code), Ct))!;
        change(entry).IsSuccess.Should().BeTrue();
        await SaveAuditedAsync(context, entry, new AuditedChange(code, "{}", "{}"));
    }

    /// <summary>G-805 y G-806. El tramo que se corrige venció el 30 de junio de 2026.</summary>
    [Fact]
    public async Task Corregir_un_tramo_vencido_se_guarda_con_su_asiento_y_si_no_se_guarda_no_lo_deja()
    {
        RequireSqlServer();
        await SaveNewAsync(New(TaxCatalogKind.DetractionCode, "EC-D1", "D1"));
        var corrected = new TaxCatalogChange(
            Name.Create("Código de prueba"), null, RateSchedule.Create([Rate(9.5m, new(2026, 1, 1), new(2026, 6, 30)), Rate(8m, new(2026, 7, 1))]));
        await using var late = Fixture.CreateContext();
        var stale = (await new TaxCatalogRepository(late).GetAsync(KeyOf("EC-D1"), Ct))!;
        await using (var context = Fixture.CreateContext())
        {
            var entry = (await new TaxCatalogRepository(context).GetAsync(KeyOf("EC-D1"), Ct))!;
            entry.Change(corrected, Operation).IsSuccess.Should().BeTrue();
            await SaveAuditedAsync(context, entry, new AuditedChange("EC-D1", """{"antes":"10,25 – ñ"}""", """{"después":9.5}"""));
        }

        stale.Activate(Operation).IsSuccess.Should().BeTrue();
        var losing = () => SaveAuditedAsync(late, stale, new AuditedChange("EC-D1", "{}", "{}"));
        await losing.Should().ThrowAsync<ConcurrencyConflictException>();

        (await ReadAsync("EC-D1"))!.Rates.Select(r => r.RatePercent).Should().Equal(9.5m, 8m);
        await using var reader = Fixture.CreateContext();
        var saved = (await reader.AuditEntries.AsNoTracking().Where(a => a.SubjectCode == "EC-D1").ToListAsync(Ct)).Should().ContainSingle("la escritura que falló no deja asiento").Which;
        (saved.ValuesBefore, saved.ValuesAfter, saved.ActorId).Should().Be(("""{"antes":"10,25 – ñ"}""", """{"después":9.5}""", Actor.GetValue()));
        saved.OccurredAt.Should().BeCloseTo(DateTimeOffset.UtcNow, TimeSpan.FromMinutes(5));
    }

    [Fact]
    public async Task Contrastar_se_guarda_y_editar_la_tasa_lo_retira()
    {
        RequireSqlServer();
        await SaveNewAsync(New(TaxCatalogKind.DetractionCode, "EC-E1", "E1"));

        await WriteAsync("EC-E1", entry => entry.Verify(Operation));
        var verified = (await ReadAsync("EC-E1"))!;
        (verified.VerifiedAt, verified.VerifiedBy, verified.Version).Should().Be((Operation.Now, Actor.GetValue(), 2));

        await WriteAsync("EC-E1", entry => entry.Activate(Operation));
        (await ReadAsync("EC-E1"))!.VerifiedBy.Should().Be(Actor.GetValue(), "activarlo no cambia lo que se contrastó");

        await ChangeAsync(KeyOf("EC-E1"), Rate(4m, new(2026, 1, 1)));
        var changed = (await ReadAsync("EC-E1"))!;
        (changed.VerifiedAt, changed.VerifiedBy).Should().Be((null, null));
    }

    /// <summary>Durante un despliegue, una réplica anterior cambia la tasa y sube la versión sin conocer la marca.</summary>
    [Fact]
    public async Task Lo_que_cambia_una_replica_anterior_deja_de_estar_contrastado()
    {
        RequireSqlServer();
        await SaveNewAsync(New(TaxCatalogKind.DetractionCode, "EC-F1", "F1"));
        await WriteAsync("EC-F1", entry => entry.Verify(Operation));
        await using (var old = Fixture.CreateContext())
        {
            await old.Database.ExecuteSqlRawAsync(
                "UPDATE [mdm].[DetractionRates] SET [RatePercent] = 3 WHERE [DetractionCode] = 'EC-F1'; UPDATE [mdm].[DetractionCodes] SET [Version] = 3 WHERE [Code] = 'EC-F1'", Ct);
        }

        (await ReadAsync("EC-F1"))!.VerifiedBy.Should().BeNull();
        await WriteAsync("EC-F1", entry => entry.Verify(Operation));
        (await ReadAsync("EC-F1"))!.VerifiedBy.Should().Be(Actor.GetValue(), "se puede volver a contrastar");
    }

    /// <summary>Como lo pide cada petición que lo toma entero.</summary>
    private static async Task WaitTurnAsync(MdmDbContext context, string name, CancellationToken ct)
    {
        if (name == SessionLock.PlaceTree)
        {
            await new GeoPlaceRepository(context).LockTreeAsync(ct);
            return;
        }

        await new TaxCatalogRepository(context).LockAsync(ct);
    }

    private static async Task ShareAsync(MdmDbContext context, string name)
    {
        await context.Database.OpenConnectionAsync(Ct);
        await context.Database.ExecuteSqlRawAsync("EXEC sp_getapplock @Resource = {0}, @LockMode = 'Shared', @LockOwner = 'Session'", [name], Ct);
    }

    /// <summary>Hasta que el motor tiene a esa sesión en espera; si no llega a verse, falla diciéndolo.</summary>
    private async Task UntilWaitingAsync(int session, Task turn)
    {
        await using var observer = Fixture.CreateContext();
        var started = Stopwatch.GetTimestamp();
        while (!turn.IsCompleted && Stopwatch.GetElapsedTime(started) < TimeSpan.FromSeconds(10))
        {
            var waiting = await observer.Database.SqlQueryRaw<int>(
                "SELECT COUNT(*) AS [Value] FROM sys.dm_tran_locks WHERE resource_type = 'APPLICATION' AND request_status IN ('WAIT', 'CONVERT') AND request_session_id = {0}",
                session).SingleAsync(Ct);
            if (waiting > 0)
            {
                return;
            }

            await Task.Delay(20, Ct);
        }

        throw new InvalidOperationException($"La sesión {session} no llegó a esperar el turno; su petición quedó en {turn.Status}.");
    }

    /// <summary>
    /// La cancelación puede llegar cuando el motor ya concedió el turno. Ese instante no se puede provocar; lo que deja, sí: una sesión con el
    /// bloqueo tomado (aquí, compartido de antes) cuya petición se cancela. Su conexión sigue abierta, como en el pool: si no lo soltara,
    /// ninguna escritura de servicios, o de lugares (D-117), pasaría.
    /// </summary>
    [Theory]
    [InlineData(SessionLock.ServiceCatalogs)]
    [InlineData(SessionLock.PlaceTree)]
    public async Task Cancelar_la_espera_no_deja_el_turno_tomado(string name)
    {
        RequireSqlServer();
        await using var leaver = Fixture.CreateContext();
        await using var other = Fixture.CreateContext();
        await using var next = Fixture.CreateContext();
        await ShareAsync(leaver, name);
        await ShareAsync(other, name);
        var session = await leaver.Database.SqlQueryRaw<int>("SELECT CAST(@@SPID AS int) AS [Value]").SingleAsync(Ct);
        using var leaving = new CancellationTokenSource();

        var turn = WaitTurnAsync(leaver, name, leaving.Token);
        await UntilWaitingAsync(session, turn);
        await leaving.CancelAsync();
        var cancelled = await Record.ExceptionAsync(() => turn);
        await other.Database.ExecuteSqlRawAsync("EXEC sp_releaseapplock @Resource = {0}, @LockOwner = 'Session'", [name], Ct);

        (cancelled is OperationCanceledException or Microsoft.Data.SqlClient.SqlException).Should().BeTrue("la espera se canceló, y dio {0}", cancelled);
        leaver.Database.GetDbConnection().State.Should().Be(System.Data.ConnectionState.Open);
        var free = await SessionLock.TryAcquireAsync(next, name, Ct);
        free.Should().NotBeNull("ninguna petición cancelada puede quedarse con el turno");
        await free!.DisposeAsync();
    }

    private static Task<IAsyncDisposable> LockAsync(MdmDbContext context, string catalog) => catalog switch
    {
        "categoría" => new ServiceCategoryRepository(context).LockAsync(Ct),
        "unidad" => new UnitOfMeasureRepository(context).LockAsync(Ct),
        _ => new TaxCatalogRepository(context).LockAsync(Ct),
    };

    /// <summary>INV-SRV-05 y D-130: desactivar algo del catálogo y publicar un servicio que lo usa no se cruzan, sea cual sea el tenant del servicio.</summary>
    [Theory]
    [InlineData("código")]
    [InlineData("categoría")]
    [InlineData("unidad")]
    public async Task Cambiar_un_catalogo_espera_a_los_servicios_que_se_estan_guardando_y_los_hace_esperar(string catalog)
    {
        RequireSqlServer();
        await using var first = Fixture.CreateContext();
        await using var second = Fixture.CreateContext(MsSqlContainerFixture.ProjectedTenants[1]);
        await using var admin = Fixture.CreateContext();
        var (mine, theirs) = (new ServiceRepository(first), new ServiceRepository(second));

        var saving = await mine.HoldCatalogsAsync(Ct);
        await (await theirs.HoldCatalogsAsync(Ct)).DisposeAsync();
        var changing = LockAsync(admin, catalog);
        await Task.Delay(300, Ct);
        changing.IsCompleted.Should().BeFalse();
        await saving.DisposeAsync();

        var turn = await changing;
        var waiting = theirs.HoldCatalogsAsync(Ct);
        await Task.Delay(300, Ct);
        waiting.IsCompleted.Should().BeFalse();
        await turn.DisposeAsync();
        await (await waiting).DisposeAsync();
    }
}

using System.Diagnostics;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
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

    /// <summary>Como lo toma cada petición: el de los lugares lo suelta su repositorio al liberarse.</summary>
    private static async Task<IAsyncDisposable> HoldAsync(MdmDbContext context, string name, CancellationToken ct)
    {
        if (name != SessionLock.PlaceTree)
        {
            return await new ServiceRepository(context).HoldTaxCatalogsAsync(ct);
        }

        var places = new GeoPlaceRepository(context);
        await places.LockTreeAsync(ct);
        return places;
    }

    /// <summary>
    /// Un cliente que se va puede cancelar cuando el motor ya concedió el turno. Las conexiones siguen abiertas, como en el pool: si una se
    /// quedara con él, ninguna escritura de servicios, o de lugares (D-117), pasaría.
    /// </summary>
    [Theory]
    [InlineData(SessionLock.TaxCatalogs)]
    [InlineData(SessionLock.PlaceTree)]
    public async Task Cancelar_la_espera_no_deja_el_turno_tomado(string name)
    {
        RequireSqlServer();
        var contexts = new List<MdmDbContext>();
        try
        {
            for (var i = 0; i < 80; i++)
            {
                var context = Fixture.CreateContext();
                contexts.Add(context);
                await context.Database.OpenConnectionAsync(Ct);
                using var leaving = new CancellationTokenSource();
                var turn = HoldAsync(context, name, leaving.Token);
                // Cada una cancela un poco más tarde, de antes a después de la respuesta: Task.Delay no baja del milisegundo.
                var started = Stopwatch.GetTimestamp();
                SpinWait.SpinUntil(() => Stopwatch.GetElapsedTime(started) >= TimeSpan.FromMicroseconds(i * 20));
                await leaving.CancelAsync();
                try
                {
                    await (await turn).DisposeAsync();
                }
                catch (Exception ex) when (ex is OperationCanceledException or Microsoft.Data.SqlClient.SqlException)
                {
                    // Cancelada: es lo que se prueba.
                }
            }

            await using var admin = Fixture.CreateContext();
            var free = await SessionLock.TryAcquireAsync(admin, name, Ct);
            free.Should().NotBeNull("ninguna petición cancelada puede quedarse con el turno");
            await free!.DisposeAsync();
        }
        finally
        {
            foreach (var context in contexts)
            {
                await context.DisposeAsync();
            }
        }
    }

    /// <summary>INV-SRV-05: desactivar un código y publicar un servicio que lo usa no se cruzan, sea cual sea el tenant del servicio.</summary>
    [Fact]
    public async Task Cambiar_un_codigo_espera_a_los_servicios_que_se_estan_guardando_y_los_hace_esperar()
    {
        RequireSqlServer();
        await using var first = Fixture.CreateContext();
        await using var second = Fixture.CreateContext(MsSqlContainerFixture.ProjectedTenants[1]);
        await using var admin = Fixture.CreateContext();
        var (mine, theirs, catalogs) = (new ServiceRepository(first), new ServiceRepository(second), new TaxCatalogRepository(admin));

        var saving = await mine.HoldTaxCatalogsAsync(Ct);
        await (await theirs.HoldTaxCatalogsAsync(Ct)).DisposeAsync();
        var changing = catalogs.LockAsync(Ct);
        await Task.Delay(300, Ct);
        changing.IsCompleted.Should().BeFalse();
        await saving.DisposeAsync();

        var turn = await changing;
        var waiting = theirs.HoldTaxCatalogsAsync(Ct);
        await Task.Delay(300, Ct);
        waiting.IsCompleted.Should().BeFalse();
        await turn.DisposeAsync();
        await (await waiting).DisposeAsync();
    }
}

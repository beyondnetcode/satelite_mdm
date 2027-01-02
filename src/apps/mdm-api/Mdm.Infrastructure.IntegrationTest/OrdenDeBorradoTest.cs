using Doukast.Tenancy.Projection;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>D-127: pedir el borrado de un tenant solo deja una fila pendiente, y dos peticiones se funden en ella.</summary>
[Collection(MsSqlCollection.Name)]
public sealed class OrdenDeBorradoTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture), IAsyncDisposable
{
    private static readonly DateTimeOffset Reset = new DateTimeOffset(2026, 12, 24, 10, 0, 0, TimeSpan.Zero).AddTicks(1_234_567);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private readonly Guid _tenant = Guid.NewGuid();

    /// <summary>La base es de toda la colección: que no lo trabaje el proceso de otra prueba.</summary>
    public async ValueTask DisposeAsync()
    {
        if (Fixture.IsAvailable)
        {
            await using var context = Fixture.CreateContext(Guid.Empty);
            await context.TenantErasures.Where(e => e.TenantId == _tenant).ExecuteDeleteAsync(CancellationToken.None);
        }
    }

    private static Task OrderAsync(MdmDbContext context, Guid tenant, DateTimeOffset? until) =>
        new SqlServerTenantErasureOrder(context, TimeProvider.System).EraseAsync(new TenantErasure(tenant, until), Ct);

    private async Task<TenantErasureRecord?> RowAsync()
    {
        await using var context = Fixture.CreateContext(Guid.Empty);
        return await context.TenantErasures.AsNoTracking().SingleOrDefaultAsync(e => e.TenantId == _tenant, Ct);
    }

    [Fact]
    public async Task Deja_una_fila_pendiente_y_no_borra_nada()
    {
        RequireSqlServer();
        await Fixture.ProjectTenantAsync(_tenant);
        await SavePartyAsync("O" + Unique, _tenant);
        await using var context = Fixture.CreateContext(_tenant);

        await OrderAsync(context, _tenant, Reset);

        (await RowAsync()).Should().Match<TenantErasureRecord>(e => e.CreatedUntil == Reset && e.Revision == 1 && e.Attempts == 0 && e.LastError == null
            && e.NextAttemptAt == e.RequestedAt && e.LastProgressAt == e.RequestedAt);
        (await context.Parties.CountAsync(Ct)).Should().Be(1);
    }

    [Theory]
    [InlineData(0, 1, 1)]
    [InlineData(1, 0, 1)]
    [InlineData(0, null, null)]
    [InlineData(null, 0, null)]
    public async Task Dos_peticiones_se_funden_y_gana_la_que_borra_mas(int? first, int? second, int? expected)
    {
        RequireSqlServer();
        static DateTimeOffset? At(int? hours) => hours is { } h ? Reset.AddHours(h) : null;
        await using var context = Fixture.CreateContext(Guid.Empty);

        await OrderAsync(context, _tenant, At(first));
        await OrderAsync(context, _tenant, At(second));

        var until = At(expected);
        (await RowAsync()).Should().Match<TenantErasureRecord>(e => e.CreatedUntil == until && e.Revision == 2);
    }

    [Fact]
    public async Task Si_la_transaccion_se_deshace_no_queda_la_fila()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Guid.Empty);
        await using (var transaction = await context.Database.BeginTransactionAsync(Ct))
        {
            await OrderAsync(context, _tenant, Reset);
            await transaction.RollbackAsync(Ct);
        }

        (await RowAsync()).Should().BeNull();
    }

    [Fact]
    public async Task Varias_peticiones_a_la_vez_dejan_una_sola_fila_con_todas()
    {
        RequireSqlServer();

        await Task.WhenAll(Enumerable.Range(0, 8).Select(async hour =>
        {
            await using var context = Fixture.CreateContext(Guid.Empty);
            await using var transaction = await context.Database.BeginTransactionAsync(Ct);
            await OrderAsync(context, _tenant, Reset.AddHours(hour));
            await transaction.CommitAsync(Ct);
        }));

        (await RowAsync()).Should().Match<TenantErasureRecord>(e => e.CreatedUntil == Reset.AddHours(7) && e.Revision == 8);
    }

    [Fact]
    public async Task Una_peticion_de_usuario_no_escribe_la_fila()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(_tenant);
        context.TenantErasures.Add(new TenantErasureRecord { TenantId = _tenant, Revision = 1 });

        await FluentActions.Awaiting(() => context.SaveChangesAsync(Ct)).Should().ThrowAsync<InvalidOperationException>();
    }
}

/// <summary>La vuelta atrás de la migración se detiene si hay un borrado sin terminar.</summary>
[Collection(OwnMsSqlCollection.Name)]
public sealed class VueltaAtrasConBorradoPendienteTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private const string Previous = "20270101104813_ArchivosQueSeVuelvenASubir";

    [Fact]
    public async Task Se_detiene_con_un_borrado_pendiente_y_pasa_sin_ninguno()
    {
        RequireSqlServer();
        var ct = TestContext.Current.CancellationToken;
        await using var context = Fixture.CreateContext(Guid.Empty);
        await new SqlServerTenantErasureOrder(context, TimeProvider.System).EraseAsync(new TenantErasure(Guid.NewGuid(), null), ct);
        var migrator = context.GetService<IMigrator>();

        await FluentActions.Awaiting(() => migrator.MigrateAsync(Previous, ct)).Should().ThrowAsync<Exception>().WithMessage("*sin terminar*");

        await context.TenantErasures.ExecuteDeleteAsync(ct);
        await migrator.MigrateAsync(Previous, ct);
        await migrator.MigrateAsync(cancellationToken: ct);
        (await context.TenantErasures.AnyAsync(ct)).Should().BeFalse();
    }
}

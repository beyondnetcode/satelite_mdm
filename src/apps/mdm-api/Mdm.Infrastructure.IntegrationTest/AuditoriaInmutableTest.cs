using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Mdm.Application.Common;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>D-139 (G-670, ADR-0016): SQL Server rechaza modificar o borrar un asiento, aunque no se pase por <c>mdm-api</c>.</summary>
[Collection(MsSqlCollection.Name)]
public sealed class AuditoriaInmutableTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private const int AppendOnly = 51670;

    private const string Insert = """
        INSERT INTO [mdm].[AuditEntries] ([Id], [TenantId], [Action], [OrganizationId], [Reason], [ActorId], [OccurredAt])
        VALUES (NEWID(), NEWID(), N'party.registered', NEWID(), N'original', N'ana', SYSDATETIMEOFFSET());
        """;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("UPDATE [mdm].[AuditEntries] SET [Reason] = N'reescrito'")]
    [InlineData("UPDATE [mdm].[AuditEntries] SET [ActorId] = N'otra' WHERE [Reason] = N'original'")]
    [InlineData("DELETE FROM [mdm].[AuditEntries]")]
    [InlineData("DELETE FROM [mdm].[AuditEntries] WHERE 1 = 0")]
    [InlineData("MERGE [mdm].[AuditEntries] AS t USING (SELECT 1 AS [x]) AS s ON 1 = 1 WHEN MATCHED THEN DELETE;")]
    public async Task La_base_rechaza_modificar_o_borrar_un_asiento(string sql)
    {
        RequireSqlServer();
        await using var context = Scratch("MdmAuditoriaDirecta");
        await context.GetService<IMigrator>().MigrateAsync(cancellationToken: Ct);
        await context.Database.ExecuteSqlRawAsync(Insert, Ct);
        var before = await ReasonsAsync(context);

        var act = () => context.Database.ExecuteSqlRawAsync(sql, Ct);

        (await act.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(AppendOnly);
        (await ReasonsAsync(context)).Should().Equal(before).And.OnlyContain(r => r == "original/ana");
    }

    [Fact]
    public async Task Un_borrado_en_bloque_de_EF_tambien_falla_y_deshace_su_transaccion()
    {
        RequireSqlServer();
        var party = await SavePartyAsync("INM" + Unique);
        await using var context = Fixture.CreateContext();
        await using (await context.Database.BeginTransactionAsync(Ct))
        {
            await context.Parties.Where(p => p.Id == party.PartyId).ExecuteUpdateAsync(s => s.SetProperty(p => p.LegalName, "No debe quedar"), Ct);
            var act = () => context.AuditEntries.Where(a => a.OrganizationId == party.PartyId).ExecuteDeleteAsync(Ct);
            (await act.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(AppendOnly);
        }

        await using var reader = Fixture.CreateContext();
        (await reader.AuditEntries.CountAsync(a => a.OrganizationId == party.PartyId, Ct)).Should().Be(1);
        (await reader.Parties.SingleAsync(p => p.Id == party.PartyId, Ct)).LegalName.Should().NotBe("No debe quedar");
    }

    [Fact]
    public async Task Las_altas_de_EF_siguen_entrando_de_una_en_una_y_en_lote_con_su_correlacion()
    {
        RequireSqlServer();
        var subject = Guid.NewGuid();
        await using var context = Fixture.CreateContext();
        var trail = new SqlServerAuditTrail(context, TimeProvider.System);
        trail.Append(new AuditEntry("prueba.una", subject, null, "prueba", null) { CorrelationId = "4bf92f3577b34da6a3ce929d0e0e4736" });
        await context.SaveChangesAsync(Ct);
        for (var i = 0; i < 60; i++)
        {
            trail.Append(new AuditEntry("prueba.lote", subject, null, "prueba", null));
        }

        await context.SaveChangesAsync(Ct);

        await using var reader = Fixture.CreateContext();
        var saved = await reader.AuditEntries.AsNoTracking().Where(a => a.OrganizationId == subject).ToListAsync(Ct);
        saved.Should().HaveCount(61);
        saved.Single(a => a.Action == "prueba.una").CorrelationId.Should().Be("4bf92f3577b34da6a3ce929d0e0e4736");
    }

    [Fact]
    public async Task AuditoriaInmutable_protege_los_asientos_que_ya_habia_y_al_revertir_los_conserva_sin_proteccion()
    {
        RequireSqlServer();
        await using var context = Scratch("MdmAuditoriaExistente");
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("ContrasteYValoresDeTributos", Ct);
        await context.Database.ExecuteSqlRawAsync(Insert, Ct);
        var delete = () => context.Database.ExecuteSqlRawAsync("DELETE FROM [mdm].[AuditEntries]", Ct);

        await migrator.MigrateAsync("AuditoriaInmutable", Ct);
        (await delete.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(AppendOnly);
        // Una réplica anterior sigue escribiendo sus asientos sin la columna nueva.
        await context.Database.ExecuteSqlRawAsync(Insert, Ct);

        await migrator.MigrateAsync("ContrasteYValoresDeTributos", Ct);
        (await ReasonsAsync(context)).Should().HaveCount(2, "revertir no borra asientos");
        await context.Database.ExecuteSqlRawAsync(Insert, Ct);
        (await delete()).Should().Be(3, "sin la migración, la base vuelve a admitirlo");

        await migrator.MigrateAsync("AuditoriaInmutable", Ct);
        (await delete.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(AppendOnly);
    }

    [Fact]
    public async Task AuditoriaInmutable_no_revierte_si_perderia_una_correlacion_y_deja_la_proteccion_puesta()
    {
        RequireSqlServer();
        await using var context = Scratch("MdmAuditoriaCorrelacion");
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("AuditoriaInmutable", Ct);
        await context.Database.ExecuteSqlRawAsync(Insert.Replace("[Reason]", "[CorrelationId]", StringComparison.Ordinal), Ct);

        var revert = () => migrator.MigrateAsync("ContrasteYValoresDeTributos", Ct);

        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);
        var delete = () => context.Database.ExecuteSqlRawAsync("DELETE FROM [mdm].[AuditEntries]", Ct);
        (await delete.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(AppendOnly);
        await context.Database.ExecuteSqlRawAsync(Insert, Ct);
    }

    /// <summary>
    /// Lo que el trigger no cubre (G-863) y el permiso que recomienda el README: quien puede alterar la tabla la vacía con <c>TRUNCATE</c>; un usuario
    /// que solo lee e inserta, no, y tampoco puede desactivar el trigger.
    /// </summary>
    [Fact]
    public async Task Truncate_se_salta_el_trigger_salvo_para_un_usuario_sin_permiso_sobre_la_tabla()
    {
        RequireSqlServer();
        await using var context = Scratch("MdmAuditoriaPermisos");
        await context.GetService<IMigrator>().MigrateAsync(cancellationToken: Ct);
        await context.Database.ExecuteSqlRawAsync("""
            CREATE USER [mdm_app] WITHOUT LOGIN;
            GRANT SELECT, INSERT, UPDATE, DELETE ON SCHEMA::[mdm] TO [mdm_app];
            DENY UPDATE, DELETE, ALTER ON OBJECT::[mdm].[AuditEntries] TO [mdm_app];
            """, Ct);

        await AsAppAsync(context, Insert);
        foreach (var sql in new[]
        {
            "UPDATE [mdm].[AuditEntries] SET [Reason] = N'reescrito'", "DELETE FROM [mdm].[AuditEntries]", "TRUNCATE TABLE [mdm].[AuditEntries]",
            "DISABLE TRIGGER [mdm].[TR_AuditEntries_AppendOnly] ON [mdm].[AuditEntries]",
        })
        {
            var act = () => AsAppAsync(context, sql);
            (await act.Should().ThrowAsync<SqlException>(sql)).Which.Number.Should().NotBe(AppendOnly, "lo para el permiso, antes que el trigger");
        }

        (await ReasonsAsync(context)).Should().Equal("original/ana");
        await context.Database.ExecuteSqlRawAsync("TRUNCATE TABLE [mdm].[AuditEntries]", Ct);
        (await ReasonsAsync(context)).Should().BeEmpty("el dueño de la tabla se salta el trigger");
    }

    /// <summary>Ejecuta la sentencia como el usuario de la aplicación y vuelve siempre al de la conexión.</summary>
    private static Task<int> AsAppAsync(MdmDbContext context, string sql) => context.Database.ExecuteSqlRawAsync(
        "EXECUTE AS USER = 'mdm_app'; BEGIN TRY EXEC sp_executesql {0}; REVERT; END TRY BEGIN CATCH REVERT; THROW; END CATCH", [sql], Ct);

    private static Task<List<string>> ReasonsAsync(MdmDbContext context) => context.Database.SqlQueryRaw<string>(
        "SELECT CONCAT([Reason], '/', [ActorId]) AS [Value] FROM [mdm].[AuditEntries]").ToListAsync(Ct);

    private MdmDbContext Scratch(string database)
    {
        var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = database }.ConnectionString);
        return context;
    }
}

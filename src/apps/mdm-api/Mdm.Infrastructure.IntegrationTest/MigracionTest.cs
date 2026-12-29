using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

[Collection(MsSqlCollection.Name)]
public sealed class MigracionTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    [Fact]
    public async Task Las_migraciones_dejaron_la_base_con_el_esquema_y_su_historia_en_mdm()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();

        var applied = await context.Database.GetAppliedMigrationsAsync();
        var history = await context.Database
            .SqlQueryRaw<string>("SELECT OBJECT_SCHEMA_NAME(OBJECT_ID(N'mdm.__EFMigrationsHistory')) AS [Value]")
            .ToListAsync();

        applied.Should().HaveCount(13);
        applied.First().Should().EndWith("_InitialCreate");
        applied.Last().Should().EndWith("_EmpresaDelTenant");
        history.Should().Equal("mdm");
    }

    [Fact]
    public async Task Aplicar_de_nuevo_es_idempotente()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();

        var pending = await MdmDatabaseMigrator.MigrateAsync(context);

        pending.Should().Be(0);
    }

    [Fact]
    public async Task La_base_tiene_los_indices_y_restricciones_con_el_nombre_declarado()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();

        var indexes = await context.Database.SqlQueryRaw<string>(
            "SELECT i.name AS [Value] FROM sys.indexes i JOIN sys.objects o ON o.object_id = i.object_id "
            + "WHERE SCHEMA_NAME(o.schema_id) IN (N'mdm', N'mdm_geo', N'mdm_regional') AND i.name IS NOT NULL").ToListAsync();
        var constraints = await context.Database.SqlQueryRaw<string>(
            "SELECT name AS [Value] FROM sys.objects WHERE SCHEMA_NAME(schema_id) IN (N'mdm', N'mdm_geo', N'mdm_regional') "
            + "AND type IN ('C', 'F')").ToListAsync();

        indexes.Should().Contain(
            "UX_Tenants_Code", "UX_Tenants_CompanyReference", "UX_TenantBranches_TenantId_Code",
            "IX_Tenants_StatusId_Code", "IX_BranchLifecycleEntries_BranchId_OccurredAt",
            "IX_Tenants_TenantId_Code", "IX_AuditEntries_TenantId_OrganizationId_OccurredAt", "IX_tenant_Code",
            "IX_AuditEntries_CountryCode_OccurredAt", "UX_Countries_Alpha2", "UX_Currencies_NumericCode", "UX_UnitsOfMeasure_Code",
            "UX_Parties_TenantId_Code", "UX_Locations_TenantId_Code", "UX_LocationIdentifiers_TenantId_Key", "UX_PartyIdentifiers_TenantId_Key",
            "UX_GeoPlaces_Path", "UX_OfficialCodes_SchemeId_Value", "UX_CountryTerritorialLevels_CountryId_AddressLevel", "IX_GeoPlaceNames_NormalizedName",
            "UX_TenantCompanies_PartyId", "IX_OfficialCodes_GeoPlaceId", "IX_GeoPlaceNames_GeoPlaceId");
        constraints.Should().Contain(
            "CK_Tenants_StatusId", "CK_TenantBranches_Closure", "FK_Tenants_ParentTenantId", "FK_TenantBranches_TenantId",
            "FK_Tenants_tenant_TenantId", "CK_AuditEntries_Subject", "CK_CountrySettings_WeekStart", "CK_UnitsOfMeasure_Conversion",
            "FK_CountrySettingsCurrencies_CurrencyCode", "FK_PartyRoles_CompanyPartyId", "FK_EstablishmentPurposes_EstablishmentId",
            "FK_TenantCompanies_PartyId", "FK_TenantCompanies_tenant_TenantId", "FK_Establishments_GeoPlaceId", "FK_Establishments_LocationId", "CK_Establishments_Location", "CK_Locations_Point", "CK_Establishments_AddressText", "FK_AddressFormatFields_CountryId", "FK_Countries_Id", "CK_GeoPlaces_LevelOrder", "CK_SourceLicenses_Evidence");
    }

    [Fact]
    public async Task DireccionNeutral_se_detiene_sin_borrar_nada_si_hay_direcciones_peruanas_guardadas()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmDireccionNeutral" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("LugaresDeGeografia");
        await context.Database.ExecuteSqlRawAsync(
            """
            ALTER TABLE [mdm].[Establishments] NOCHECK CONSTRAINT ALL;
            INSERT INTO [mdm].[Establishments] ([Id], [Code], [KindCode], [Name], [IsPrincipal], [IsActive], [IsClosed], [AddressLine1], [AddressCountryCode], [District], [TenantId], [PartyId])
            VALUES (NEWID(), N'S1', 'BRANCH', N'S', 0, 1, 0, N'Av.', 'PE', N'Miraflores', NEWID(), NEWID());
            """);

        var migrate = () => migrator.MigrateAsync("DireccionNeutral");

        (await migrate.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);
        (await context.Database.SqlQueryRaw<string>("SELECT [District] AS [Value] FROM [mdm].[Establishments]").ToListAsync()).Should().Equal("Miraflores");

        await context.Database.ExecuteSqlRawAsync("UPDATE [mdm].[Establishments] SET [District] = NULL");
        await migrate.Should().NotThrowAsync();
    }

    [Fact]
    public async Task Los_instantes_se_guardan_con_precision_de_milisegundos()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();

        var scales = await context.Database.SqlQueryRaw<int>(
            "SELECT CAST(scale AS int) AS [Value] FROM sys.columns "
            + "WHERE object_id = OBJECT_ID(N'mdm.Tenants') AND name IN (N'CreatedAt', N'UpdatedAt')").ToListAsync();

        scales.Should().Equal(3, 3);
    }
}

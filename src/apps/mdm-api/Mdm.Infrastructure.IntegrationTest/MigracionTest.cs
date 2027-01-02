using Doukast.Tenancy.Projection;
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

        applied.Should().HaveCount(33);
        applied.First().Should().EndWith("_InitialCreate");
        applied.Last().Should().EndWith("_AnularRelacionesFuturas");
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
            "IX_AuditEntries_TenantId_OrganizationId_OccurredAt", "IX_tenant_Code",
            "IX_AuditEntries_CountryCode_OccurredAt", "UX_Countries_Alpha2", "UX_Currencies_NumericCode", "AK_UnitsOfMeasure_Code", "AK_ServiceCategories_Code",
            "UX_Services_TenantId_Code", "UX_DetractionCodes_CountryCode_OfficialCode", "UX_TaxAffectationTypes_CountryCode_OfficialCode",
            "UX_Parties_TenantId_Code", "UX_Locations_TenantId_Code", "UX_LocationIdentifiers_TenantId_Key", "UX_PartyIdentifiers_TenantId_Key",
            "UX_GeoPlaces_Path", "UX_OfficialCodes_SchemeId_Value", "UX_CountryTerritorialLevels_CountryId_AddressLevel", "IX_GeoPlaceNames_NormalizedName",
            "UX_TenantCompanies_PartyId", "IX_OfficialCodes_GeoPlaceId", "IX_GeoPlaceNames_GeoPlaceId",
            "UX_PartyBusinessUnits_PartyId_Unit_ValidFrom", "UX_PartyBusinessUnitSystems_InUse", "IX_PartyRelationships_TenantId_ToPartyId_KindCode",
            "UX_FillingSites_PartyId_Code", "UX_FillingZones_FillingSiteId_Code", "IX_FillingSites_TenantId_Code", "IX_FillingSites_TenantId_LocationId",
            "UX_ExternalReferences_TenantId_Key", "IX_ExternalReferences_TenantId_PartyId_EstablishmentId", "IX_ExternalReferences_TenantId_ServiceId");
        constraints.Should().Contain(
            "FK_Parties_tenant_TenantId", "FK_Locations_tenant_TenantId", "CK_AuditEntries_Subject", "CK_CountrySettings_WeekStart", "CK_UnitsOfMeasure_Conversion",
            "FK_CountrySettingsCurrencies_CurrencyCode", "FK_UnitOfMeasureTaxCodes_UnitId", "FK_PartyRoles_CompanyPartyId", "FK_EstablishmentPurposes_EstablishmentId",
            "FK_ServiceTaxTreatments_Usage", "FK_ServiceTaxTreatments_DetractionCode", "FK_ServiceHistory_ServiceId", "CK_Services_FirstActivation",
            "FK_FillingSites_EstablishmentId", "FK_FillingSites_LocationId", "FK_FillingZones_FillingSiteId", "CK_FillingSites_Closure", "CK_FillingSites_Point",
            "CK_ExternalReferences_Object", "FK_ExternalReferences_ExternalObjectType", "FK_ExternalReferences_PartyRoleId", "AK_PartyRoles_TenantId_PartyId_Id",
            "FK_PartyBusinessUnitSystems_InstanceCode", "CK_PartyBusinessUnits_Closure", "CK_PartyRelationships_Ends", "FK_PartyRelationships_ToPartyId",
            "FK_TenantCompanies_PartyId", "FK_TenantCompanies_tenant_TenantId", "FK_TenantRegion_tenant_TenantId", "FK_Establishments_GeoPlaceId", "FK_Establishments_LocationId", "CK_Establishments_Location", "CK_Locations_Point", "CK_Establishments_AddressText", "FK_AddressFormatFields_CountryId", "FK_Countries_Id", "CK_GeoPlaces_LevelOrder", "CK_SourceLicenses_Evidence");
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
    public async Task RegionDelTenantEnSuTabla_conserva_la_region_de_cada_tenant_al_subir_y_al_bajar()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmRegionDelTenant" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("EmpresaDelTenant");
        await context.Database.ExecuteSqlRawAsync(
            """
            INSERT INTO [mdm].[tenant] ([Id], [SsmTenantParentId], [Code], [Name], [Type], [Status], [IsEntitled], [SourceSequence], [SyncedAt],
                [RegionCountryCode], [RegionTimeZone], [RegionFormatLocale], [RegionDateFormat], [RegionClockCycle], [RegionWeekStart], [RegionCurrencyCode], [RegionMeasurementSystem])
            VALUES (NEWID(), 'c1c1c1c1-0000-0000-0000-000000000001', N'CON', N'Con', N'EXTERNAL', N'ACTIVE', 1, 1, SYSDATETIMEOFFSET(),
                N'CL', N'America/Santiago', N'es-CL', N'dd/MM/yyyy', N'h23', 1, N'CLP', N'metric'),
                (NEWID(), 'c1c1c1c1-0000-0000-0000-000000000002', N'SIN', N'Sin', N'EXTERNAL', N'ACTIVE', 1, 1, SYSDATETIMEOFFSET(),
                NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
            """);

        await migrator.MigrateAsync("RegionDelTenantEnSuTabla");

        var regions = await context.Set<TenantProjection>().AsNoTracking().ToDictionaryAsync(t => t.Code, t => t.Region);
        regions["CON"].Should().Be(new TenantRegion("CL", "America/Santiago", "es-CL", "dd/MM/yyyy", "h23", 1, "CLP", "metric"));
        regions["SIN"].Should().BeNull();

        await migrator.MigrateAsync("EmpresaDelTenant");
        (await context.Database.SqlQueryRaw<string>(
            "SELECT CONCAT_WS(N'|', [Code], [RegionCountryCode], [RegionTimeZone], [RegionFormatLocale], [RegionDateFormat], [RegionClockCycle], [RegionWeekStart], "
            + "[RegionCurrencyCode], [RegionMeasurementSystem]) AS [Value] FROM [mdm].[tenant]").ToListAsync())
            .Should().BeEquivalentTo("CON|CL|America/Santiago|es-CL|dd/MM/yyyy|h23|1|CLP|metric", "SIN");
    }

    [Fact]
    public async Task RetiradaDelModeloDeOrganizaciones_se_detiene_sin_borrar_nada_si_hay_organizaciones_guardadas()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmRetirada" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("RegionDelTenantEnSuTabla");
        await context.Database.ExecuteSqlRawAsync(
            """
            ALTER TABLE [mdm].[Tenants] NOCHECK CONSTRAINT ALL;
            INSERT INTO [mdm].[Tenants] ([Id], [TenantId], [Code], [Name], [OrganizationTypeId], [StatusId], [Version], [CreatedBy], [CreatedAt], [AuditTimeSpan])
            VALUES (NEWID(), NEWID(), N'ORG', N'Org', 1, 1, 1, N'prueba', SYSDATETIMEOFFSET(), N'0');
            INSERT INTO [mdm].[AuditEntries] ([Id], [TenantId], [Action], [OrganizationId], [ActorId], [OccurredAt])
            VALUES (NEWID(), NEWID(), N'tenant.created', NEWID(), N'prueba', SYSDATETIMEOFFSET());
            """);

        var migrate = () => migrator.MigrateAsync("RetiradaDelModeloDeOrganizaciones");

        (await migrate.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);
        (await context.Database.SqlQueryRaw<string>("SELECT [Code] AS [Value] FROM [mdm].[Tenants]").ToListAsync()).Should().Equal("ORG");

        await context.Database.ExecuteSqlRawAsync("DELETE FROM [mdm].[Tenants]");
        await migrate.Should().NotThrowAsync();
        (await OldTablesAsync(context)).Should().BeEmpty();
        (await context.Database.SqlQueryRaw<string>("SELECT [Action] AS [Value] FROM [mdm].[AuditEntries]").ToListAsync())
            .Should().Equal(["tenant.created"], "la auditoría se conserva (ADR-0016)");

        await migrator.MigrateAsync("RegionDelTenantEnSuTabla");
        (await OldTablesAsync(context)).Should().HaveCount(3, "revertir las vuelve a crear, vacías");
    }

    [Fact]
    public async Task CodigoTributarioPorPais_conserva_el_codigo_de_cada_unidad_y_no_revierte_si_perderia_alguno()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmCodigoTributario" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("RetiradaDelModeloDeOrganizaciones");
        const string OldCodes = "SELECT CONCAT([Code] COLLATE DATABASE_DEFAULT, N'=', [SunatCode] COLLATE DATABASE_DEFAULT) AS [Value] FROM [mdm].[UnitsOfMeasure] WHERE [SunatCode] IS NOT NULL";
        var before = await context.Database.SqlQueryRaw<string>(OldCodes).ToListAsync();
        before.Should().NotBeEmpty();

        await migrator.MigrateAsync("CodigoTributarioPorPais");

        var units = await context.UnitsOfMeasure.AsNoTracking().Include(u => u.TaxCodes).ToListAsync();
        units.SelectMany(u => u.TaxCodes.Select(t => $"{u.Code}={t.Code}")).Should().BeEquivalentTo(before);
        units.SelectMany(u => u.TaxCodes).Should().OnlyContain(t => t.CountryCode == "PE");
        units.Should().Contain(u => u.TaxCodes.Count == 0, "una unidad sin código no gana uno vacío");

        await context.Database.ExecuteSqlRawAsync(
            "INSERT INTO [mdm].[UnitOfMeasureTaxCodes] ([UnitId], [CountryCode], [Code]) SELECT [Id], 'CL', '06' FROM [mdm].[UnitsOfMeasure] WHERE [Code] = N'TONNE'");
        var revert = () => migrator.MigrateAsync("RetiradaDelModeloDeOrganizaciones");
        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);

        await context.Database.ExecuteSqlRawAsync("DELETE FROM [mdm].[UnitOfMeasureTaxCodes] WHERE [CountryCode] = 'CL'");
        await revert.Should().NotThrowAsync();
        (await context.Database.SqlQueryRaw<string>(OldCodes).ToListAsync()).Should().BeEquivalentTo(before);
    }

    [Fact]
    public async Task Servicios_no_revierte_con_servicios_guardados_y_sin_ellos_va_y_vuelve()
    {
        RequireSqlServer();
        var ct = TestContext.Current.CancellationToken;
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmServicios" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("Servicios", ct);
        await context.Database.ExecuteSqlRawAsync(
            """
            ALTER TABLE [mdm].[Services] NOCHECK CONSTRAINT ALL;
            INSERT INTO [mdm].[Services] ([Id], [TenantId], [Code], [Name], [CategoryCode], [UnitOfMeasureCode], [IsIntegratedLogisticsService], [StatusId], [Version], [CreatedBy], [CreatedAt], [AuditTimeSpan])
            VALUES (NEWID(), NEWID(), N'DIST', N'Distribución', N'TRANSPORT', N'DAY', 0, 1, 1, N'prueba', SYSDATETIMEOFFSET(), N'0');
            """,
            ct);
        var revert = () => migrator.MigrateAsync("CategoriasDeServicio", ct);

        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);
        (await context.Database.SqlQueryRaw<string>("SELECT [Code] AS [Value] FROM [mdm].[Services]").ToListAsync(ct)).Should().Equal("DIST");
        (await ServiceTablesAsync(context)).Should().HaveCount(8, "no se borró nada");

        await context.Database.ExecuteSqlRawAsync("DELETE FROM [mdm].[Services]", ct);
        await revert.Should().NotThrowAsync();
        (await ServiceTablesAsync(context)).Should().BeEmpty();

        await migrator.MigrateAsync("Servicios", ct);
        (await ServiceTablesAsync(context)).Should().HaveCount(8, "vuelve a crearlas");
    }

    private static Task<List<string>> ServiceTablesAsync(MdmDbContext context) => context.Database.SqlQueryRaw<string>(
        "SELECT name AS [Value] FROM sys.tables WHERE SCHEMA_NAME(schema_id) = N'mdm' AND name IN (N'Services', N'ServiceUsages', N'ServiceTaxTreatments', N'ServiceHistory', "
        + "N'AdditionalDataProfiles', N'TaxAffectationTypes', N'DetractionCodes', N'DetractionRates')").ToListAsync();

    [Theory]
    [InlineData("UPDATE [mdm].[BusinessUnits] SET [Version] = 2, [Name] = N'Depósito' WHERE [Code] = 'DEPOT'", "UPDATE [mdm].[BusinessUnits] SET [Version] = 1")]
    [InlineData(
        "INSERT INTO [mdm].[BusinessUnits] ([Id], [Code], [Name], [IsActive], [Version], [CreatedBy], [CreatedAt], [AuditTimeSpan]) VALUES (NEWID(), 'NUEVA', N'Nueva', 1, 1, N'ana', SYSDATETIMEOFFSET(), N'')",
        "DELETE FROM [mdm].[BusinessUnits] WHERE [Code] = 'NUEVA'")]
    [InlineData("UPDATE [mdm].[RelationshipKinds] SET [Version] = 2 WHERE [Code] = 'AGENT_OF'", "UPDATE [mdm].[RelationshipKinds] SET [Version] = 1")]
    [InlineData(
        "ALTER TABLE [mdm].[PartyBusinessUnits] NOCHECK CONSTRAINT ALL; INSERT INTO [mdm].[PartyBusinessUnits] ([Id], [TenantId], [PartyId], [PartyRoleId], [BusinessUnitCode], [StatusId], [ValidFrom], [CreatedAt], [CreatedBy]) VALUES (NEWID(), NEWID(), NEWID(), NEWID(), 'DEPOT', 1, '2026-01-01', SYSDATETIMEOFFSET(), N'ana')",
        "DELETE FROM [mdm].[PartyBusinessUnits]")]
    [InlineData(
        "ALTER TABLE [mdm].[PartyRelationships] NOCHECK CONSTRAINT ALL; INSERT INTO [mdm].[PartyRelationships] ([Id], [TenantId], [FromPartyId], [ToPartyId], [KindCode], [StatusId], [ValidFrom], [Version], [CreatedAt], [CreatedBy], [AuditTimeSpan]) VALUES (NEWID(), NEWID(), NEWID(), NEWID(), 'PARENT_OF', 1, '2026-01-01', 1, SYSDATETIMEOFFSET(), N'ana', N'')",
        "DELETE FROM [mdm].[PartyRelationships]")]
    public async Task UnidadesDeNegocioYRelaciones_no_revierte_si_perderia_algo_guardado(string save, string discard)
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmUnidadesYRelaciones" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("UnidadesDeNegocioYRelaciones");
        await context.Database.ExecuteSqlRawAsync(save);
        var revert = () => migrator.MigrateAsync("Servicios");

        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);
        (await context.BusinessUnits.CountAsync()).Should().BeGreaterThanOrEqualTo(3, "no se borró nada");

        await context.Database.ExecuteSqlRawAsync(discard);
        await revert.Should().NotThrowAsync();
        await migrator.MigrateAsync("UnidadesDeNegocioYRelaciones");
        (await context.BusinessUnits.Select(u => u.Code).ToListAsync()).Should().BeEquivalentTo("DEPOT", "EMPTY_CONTAINERS", "TRANSPORT");
    }

    [Theory]
    [InlineData("UPDATE [mdm].[FillingSiteKinds] SET [Version] = 2 WHERE [Code] = 'FIELD'", "UPDATE [mdm].[FillingSiteKinds] SET [Version] = 1")]
    [InlineData(
        "INSERT INTO [mdm].[FillingSiteKinds] ([Code], [Name], [IsActive], [Version], [CreatedBy], [CreatedAt], [AuditTimeSpan]) VALUES ('NUEVO', N'Nuevo', 1, 1, N'ana', SYSDATETIMEOFFSET(), N'')",
        "DELETE FROM [mdm].[FillingSiteKinds] WHERE [Code] = 'NUEVO'")]
    [InlineData(
        "ALTER TABLE [mdm].[FillingSites] NOCHECK CONSTRAINT ALL; INSERT INTO [mdm].[FillingSites] ([Id], [TenantId], [PartyId], [EstablishmentId], [Code], [Name], [KindCode], [StatusId], [AcceptsReefer], [AcceptsDangerousGoods], [ValidFrom], [CreatedAt], [CreatedBy]) VALUES (NEWID(), NEWID(), NEWID(), NEWID(), N'P1', N'Planta', 'FIELD', 1, 0, 0, '2026-01-01', SYSDATETIMEOFFSET(), N'ana')",
        "DELETE FROM [mdm].[FillingSites]")]
    public async Task LugaresDeLlenado_no_revierte_si_perderia_algo_guardado(string save, string discard)
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmLugaresDeLlenado" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("LugaresDeLlenado");
        await context.Database.ExecuteSqlRawAsync(save);
        var revert = () => migrator.MigrateAsync("UnidadesDeNegocioYRelaciones");

        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);
        (await context.FillingSiteKinds.CountAsync()).Should().BeGreaterThanOrEqualTo(4, "no se borró nada");

        await context.Database.ExecuteSqlRawAsync(discard);
        await revert.Should().NotThrowAsync();
        await migrator.MigrateAsync("LugaresDeLlenado");
        (await context.FillingSiteKinds.Select(k => k.Code).ToListAsync()).Should().BeEquivalentTo("FIELD", "OTHER", "PACKING_PLANT", "WAREHOUSE");
    }

    private const string ConfirmedNames = """
        SELECT CONCAT([Code] COLLATE DATABASE_DEFAULT, '=', [Name] COLLATE DATABASE_DEFAULT, '/', [Version]) AS [Value] FROM [mdm].[BusinessUnits]
        UNION ALL SELECT CONCAT([Code] COLLATE DATABASE_DEFAULT, '=', [Name] COLLATE DATABASE_DEFAULT, '/', [Version]) FROM [mdm].[FillingSiteKinds]
        """;

    /// <summary>D-136: los nombres confirmados, iguales en una base nueva y en una que ya tenía la carga.</summary>
    [Fact]
    public async Task ContrasteYValoresDeTributos_deja_los_nombres_confirmados_en_una_base_nueva()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmNombresNuevos" }.ConnectionString);
        await context.GetService<IMigrator>().MigrateAsync("ContrasteYValoresDeTributos");

        (await context.Database.SqlQueryRaw<string>(ConfirmedNames).ToListAsync()).Should().BeEquivalentTo(
            "DEPOT=Depósito/1", "EMPTY_CONTAINERS=Contenedores vacíos/1", "TRANSPORT=Transportes/1",
            "FIELD=Fundo/1", "OTHER=Otro/1", "PACKING_PLANT=Planta de empaque/1", "WAREHOUSE=Almacén/1");
    }

    [Fact]
    public async Task ContrasteYValoresDeTributos_no_pisa_lo_corregido_a_mano_ni_toca_los_asientos_y_vuelve_atras_si_no_pierde_nada()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmNombresConfirmados" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("BorradosDeTenantPendientes");
        // Uno con otro nombre, uno con el definitivo ya puesto a mano, uno que solo cambió las mayúsculas y uno editado sin tocar el nombre.
        await context.Database.ExecuteSqlRawAsync("""
            UPDATE [mdm].[BusinessUnits] SET [Name] = N'Depósito temporal', [Version] = 2 WHERE [Code] = 'DEPOT';
            UPDATE [mdm].[BusinessUnits] SET [Name] = N'Transportes', [Version] = 2 WHERE [Code] = 'TRANSPORT';
            UPDATE [mdm].[FillingSiteKinds] SET [Name] = N'FUNDO (PROPUESTA)', [Version] = 2 WHERE [Code] = 'FIELD';
            UPDATE [mdm].[BusinessUnits] SET [IsActive] = 0, [Version] = 3 WHERE [Code] = 'EMPTY_CONTAINERS';
            INSERT INTO [mdm].[AuditEntries] ([Id], [TenantId], [Action], [OrganizationId], [ActorId], [OccurredAt])
            VALUES (NEWID(), NEWID(), N'detraction_code.changed', NEWID(), N'ana', SYSDATETIMEOFFSET());
            """);

        await migrator.MigrateAsync("ContrasteYValoresDeTributos");
        string[] migrated =
        [
            "DEPOT=Depósito temporal/2", "TRANSPORT=Transportes/2", "FIELD=FUNDO (PROPUESTA)/2", "EMPTY_CONTAINERS=Contenedores vacíos/3",
            "OTHER=Otro/1", "PACKING_PLANT=Planta de empaque/1", "WAREHOUSE=Almacén/1",
        ];
        (await context.Database.SqlQueryRaw<string>(ConfirmedNames).ToListAsync()).Should().BeEquivalentTo(migrated);
        (await context.Database.SqlQueryRaw<int>(
            "SELECT COUNT(*) AS [Value] FROM [mdm].[AuditEntries] WHERE [SubjectCode] IS NULL AND [ValuesBefore] IS NULL AND [ValuesAfter] IS NULL").ToListAsync()).Should().Equal(1);

        // Una réplica anterior sigue escribiendo sus asientos sin las columnas nuevas.
        await context.Database.ExecuteSqlRawAsync("""
            INSERT INTO [mdm].[AuditEntries] ([Id], [TenantId], [Action], [OrganizationId], [ActorId], [OccurredAt])
            VALUES (NEWID(), NEWID(), N'detraction_code.changed', NEWID(), N'ana', SYSDATETIMEOFFSET())
            """);

        await migrator.MigrateAsync("BorradosDeTenantPendientes");
        (await context.Database.SqlQueryRaw<string>(ConfirmedNames).ToListAsync()).Should().BeEquivalentTo(
            "DEPOT=Depósito temporal/2", "TRANSPORT=Transportes/2", "FIELD=FUNDO (PROPUESTA)/2", "EMPTY_CONTAINERS=Contenedores vacíos/3",
            "OTHER=Otro (propuesta)/1", "PACKING_PLANT=Planta de empaque (propuesta)/1", "WAREHOUSE=Almacén (propuesta)/1");
        await migrator.MigrateAsync("ContrasteYValoresDeTributos");
        (await context.Database.SqlQueryRaw<string>(ConfirmedNames).ToListAsync()).Should().BeEquivalentTo(migrated);
    }

    [Theory]
    [InlineData(
        "INSERT INTO [mdm].[AuditEntries] ([Id], [TenantId], [Action], [OrganizationId], [SubjectCode], [ValuesAfter], [ActorId], [OccurredAt]) VALUES (NEWID(), NEWID(), N'detraction_code.changed', NEWID(), N'PE-037', N'x', N'ana', SYSDATETIMEOFFSET())",
        "DELETE FROM [mdm].[AuditEntries]")]
    [InlineData(
        "UPDATE [mdm].[DetractionCodes] SET [VerifiedAt] = SYSDATETIMEOFFSET(), [VerifiedBy] = N'ana', [VerifiedVersion] = 1 WHERE [Code] = 'PE-037'",
        "UPDATE [mdm].[DetractionCodes] SET [VerifiedAt] = NULL, [VerifiedBy] = NULL, [VerifiedVersion] = NULL")]
    public async Task ContrasteYValoresDeTributos_no_revierte_si_perderia_valores_o_marcas(string save, string discard)
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmValoresDeTributos" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("ContrasteYValoresDeTributos");
        await context.Database.ExecuteSqlRawAsync(save);
        var revert = () => migrator.MigrateAsync("BorradosDeTenantPendientes");

        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);

        await context.Database.ExecuteSqlRawAsync(discard);
        await revert.Should().NotThrowAsync();
    }

    [Fact]
    public async Task ReferenciasExternas_no_revierte_mientras_haya_alguna()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmReferenciasExternas" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("ReferenciasExternas");
        await context.Database.ExecuteSqlRawAsync("""
            ALTER TABLE [mdm].[ExternalReferences] NOCHECK CONSTRAINT ALL;
            INSERT INTO [mdm].[ExternalReferences] ([Id], [TenantId], [ExternalSystemId], [ExternalObjectType], [ExternalKey], [ObjectKind], [PartyId], [StatusId], [Version], [CreatedBy], [CreatedAt], [AuditTimeSpan])
            VALUES (NEWID(), NEWID(), NEWID(), 'COMPANY', N'1000', 2, NEWID(), 1, 1, N'ana', SYSDATETIMEOFFSET(), N'')
            """);
        var revert = () => migrator.MigrateAsync("LugaresDeLlenado");

        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);

        await context.Database.ExecuteSqlRawAsync("DELETE FROM [mdm].[ExternalReferences]");
        await revert.Should().NotThrowAsync();
        await migrator.MigrateAsync("ReferenciasExternas");
        (await context.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM [mdm].[ExternalReferences]").ToListAsync()).Should().Equal(0);
    }

    [Fact]
    public async Task AsociacionesDeServicios_no_revierte_mientras_haya_alguna()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmAsociacionesDeServicios" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("AsociacionesDeServicios");
        await context.Database.ExecuteSqlRawAsync("""
            ALTER TABLE [mdm].[ServiceUsageAssignments] NOCHECK CONSTRAINT ALL;
            INSERT INTO [mdm].[ServiceUsageAssignments] ([Id], [TenantId], [ServiceId], [KindId], [PartyId], [BusinessUnitCode], [StatusId], [ValidFrom], [CreatedAt], [CreatedBy])
            VALUES (NEWID(), NEWID(), NEWID(), 1, NEWID(), 'DEPOT', 1, '2026-01-01', SYSDATETIMEOFFSET(), N'ana')
            """);
        var revert = () => migrator.MigrateAsync("ReferenciasExternas");

        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);

        await context.Database.ExecuteSqlRawAsync("DELETE FROM [mdm].[ServiceUsageAssignments]");
        await revert.Should().NotThrowAsync();
        await migrator.MigrateAsync("AsociacionesDeServicios");
        (await context.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM [mdm].[ServiceUsageAssignments]").ToListAsync()).Should().Equal(0);
    }

    [Fact]
    public async Task EventoDeServicios_da_identificador_a_los_usos_que_ya_habia_y_al_revertir_vacia_su_cola()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmEventoDeServicios" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("AsociacionesDeServicios");
        await context.Database.ExecuteSqlRawAsync("""
            ALTER TABLE [mdm].[ServiceUsages] NOCHECK CONSTRAINT ALL;
            INSERT INTO [mdm].[ServiceUsages] ([ServiceId], [KindId], [TenantId], [StatusId], [EverActivated])
            VALUES (NEWID(), 1, NEWID(), 1, 0), (NEWID(), 1, NEWID(), 1, 0), (NEWID(), 2, NEWID(), 1, 0)
            """);

        await migrator.MigrateAsync("EventoDeServicios");

        var ids = await context.Database.SqlQueryRaw<Guid>("SELECT [Id] AS [Value] FROM [mdm].[ServiceUsages]").ToListAsync();
        ids.Should().HaveCount(3).And.OnlyHaveUniqueItems().And.NotContain(Guid.Empty);

        await context.Database.ExecuteSqlRawAsync("""
            INSERT INTO [mdm].[OutboxMessages] ([EventId], [Stream], [Type], [Key], [OccurredAt], [Attempts])
            VALUES (NEWID(), 'service', 'mdm.service.removed', 'x', SYSDATETIMEOFFSET(), 0), (NEWID(), 'location', 'mdm.location.removed', 'y', SYSDATETIMEOFFSET(), 0)
            """);
        await migrator.MigrateAsync("AsociacionesDeServicios");
        (await context.Database.SqlQueryRaw<string>("SELECT [Stream] AS [Value] FROM [mdm].[OutboxMessages]").ToListAsync()).Should().Equal("location");
    }

    [Fact]
    public async Task FechaDelLugarDeLaSede_deja_sin_fecha_las_sedes_que_ya_habia_y_al_revertir_las_conserva()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmFechaDelLugar" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("EventoDeServicios");
        await context.Database.ExecuteSqlRawAsync("""
            ALTER TABLE [mdm].[Establishments] NOCHECK CONSTRAINT ALL;
            INSERT INTO [mdm].[Establishments] ([Id], [TenantId], [PartyId], [Code], [KindCode], [Name], [IsPrincipal], [IsActive], [IsClosed], [AddressLine1], [AddressCountryCode], [GeoPlaceId])
            VALUES (NEWID(), NEWID(), NEWID(), 'S1', 'BRANCH', 'Sede', 0, 1, 0, 'Calle 1', 'PE', NEWID())
            """);

        await migrator.MigrateAsync("FechaDelLugarDeLaSede");
        (await context.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM [mdm].[Establishments] WHERE [PlacedAt] IS NULL").ToListAsync()).Should().Equal(1);

        await context.Database.ExecuteSqlRawAsync("UPDATE [mdm].[Establishments] SET [PlacedAt] = SYSDATETIMEOFFSET()");
        await migrator.MigrateAsync("EventoDeServicios");
        (await context.Database.SqlQueryRaw<string>("SELECT [Code] AS [Value] FROM [mdm].[Establishments] WHERE [GeoPlaceId] IS NOT NULL").ToListAsync()).Should().Equal("S1");
    }

    [Theory]
    [InlineData("12")]
    [InlineData("13")]
    [InlineData("14")]
    [InlineData("NULL")]
    public async Task EstadosUneceQueFaltaban_conserva_los_puertos_que_habia_y_no_revierte_con_uno_que_el_esquema_anterior_no_admite(string status)
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmEstadosUnece" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("FechaDelLugarDeLaSede");
#pragma warning disable EF1002 // Los dos valores los escribe esta prueba.
        var port = (string code, string state) => context.Database.ExecuteSqlRawAsync($"""
            INSERT INTO [mdm_geo].[GeoPlaces] ([Id], [TypeId], [CountryPlaceId], [ParentId], [PathSegment], [Path], [Depth], [OfficialName], [NormalizedName], [StatusId], [Version], [CreatedAt], [CreatedBy], [AuditTimeSpan], [UneceStatusId], [TradeOriginId])
            SELECT NEWID(), 4, [Id], [Id], '{code}', 'PE/{code}', 1, N'Puerto', N'PUERTO', 1, 1, SYSDATETIMEOFFSET(), N'ana', N'', {state}, 1 FROM [mdm_geo].[GeoPlaces] WHERE [Path] = 'PE'
            """);
#pragma warning restore EF1002
        await port("PEAAA", "1");
        var rejected = () => port("PEBBB", status);
        (await rejected.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(547);

        await migrator.MigrateAsync("EstadosUneceQueFaltaban");
        await rejected.Should().NotThrowAsync();
        var revert = () => migrator.MigrateAsync("FechaDelLugarDeLaSede");
        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);

        await context.Database.ExecuteSqlRawAsync("UPDATE [mdm_geo].[GeoPlaces] SET [UneceStatusId] = 3 WHERE [PathSegment] = 'PEBBB'");
        await revert.Should().NotThrowAsync();
        (await context.Database.SqlQueryRaw<int>("SELECT CAST([UneceStatusId] AS int) AS [Value] FROM [mdm_geo].[GeoPlaces] WHERE [TypeId] = 4 ORDER BY [PathSegment]").ToListAsync()).Should().Equal(1, 3);
        await context.Database.ExecuteSqlRawAsync("DELETE FROM [mdm_geo].[GeoPlaces] WHERE [TypeId] = 4");
    }

    [Fact]
    public async Task FechaDelLugarDeLaUbicacion_deja_sin_fecha_las_que_ya_habia_y_al_revertir_las_conserva()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmFechaDeLaUbicacion" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("EstadosUneceQueFaltaban");
        await context.Database.ExecuteSqlRawAsync("""
            ALTER TABLE [mdm].[Locations] NOCHECK CONSTRAINT ALL;
            INSERT INTO [mdm].[Locations] ([Id], [TenantId], [Code], [Name], [TypeCode], [CountryCode], [GeoPlaceId], [ValidFrom], [StatusId], [Version], [CreatedAt], [CreatedBy], [AuditTimeSpan])
            VALUES (NEWID(), NEWID(), 'L1', N'Patio', 'CONTAINER_YARD', 'PE', NEWID(), '2026-01-01', 1, 1, SYSDATETIMEOFFSET(), N'ana', N'')
            """);

        await migrator.MigrateAsync("FechaDelLugarDeLaUbicacion");
        (await context.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM [mdm].[Locations] WHERE [PlacedAt] IS NULL").ToListAsync()).Should().Equal(1);

        await context.Database.ExecuteSqlRawAsync("UPDATE [mdm].[Locations] SET [PlacedAt] = SYSDATETIMEOFFSET()");
        await migrator.MigrateAsync("EstadosUneceQueFaltaban");
        (await context.Database.SqlQueryRaw<string>("SELECT [Code] AS [Value] FROM [mdm].[Locations] WHERE [GeoPlaceId] IS NOT NULL").ToListAsync()).Should().Equal("L1");
    }

    [Fact]
    public async Task ArchivosQueSeVuelvenASubir_admite_repetir_uno_aplicado_y_no_revierte_mientras_haya_repetidos()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmArchivosRepetidos" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("ArchivosQueSeVuelvenASubir");
        await context.Database.ExecuteSqlRawAsync("ALTER TABLE [mdm_geo].[ImportBatches] NOCHECK CONSTRAINT ALL");
        Task<int> AddAsync(int status) => context.Database.ExecuteSqlAsync($"""
            INSERT INTO [mdm_geo].[ImportBatches] ([Id], [SourceLicenseId], [SourceVersion], [DataCutoffDate], [FormatId], [FileName], [FileSha256], [FileSizeBytes], [StatusId],
                [AddedCount], [ChangedCount], [RemovedCount], [SuccessionCount], [ErrorCount], [PendingDecisionCount], [AppliedCount], [FailedCount], [UploadedAt], [UploadedBy], [Version])
            VALUES (NEWID(), '00000000-0000-0000-0000-000000000001', N'2025-1', '2025-07-01', 1, N'unlocode.csv', 0x01, 1, {status}, 0, 0, 0, 0, 0, 0, 0, 0, SYSDATETIMEOFFSET(), N'ana', 1)
            """);

        // Uno aplicado, otro aplicado con errores y otro en revisión: el siguiente sin terminar choca.
        await AddAsync(7);
        await AddAsync(8);
        await AddAsync(3);
        (await ((Func<Task>)(() => AddAsync(1))).Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(2601);

        var revert = () => migrator.MigrateAsync("FechaDelLugarDeLaUbicacion");
        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);
        (await context.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM [mdm_geo].[ImportBatches]").ToListAsync()).Should().Equal(3);

        await context.Database.ExecuteSqlRawAsync("UPDATE [mdm_geo].[ImportBatches] SET [StatusId] = 9 WHERE [StatusId] <> 7");
        await revert();
        (await ((Func<Task>)(() => AddAsync(1))).Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(2601, "el índice anterior tampoco admite repetir uno aplicado");
    }

    /// <summary>D-141: con datos va y vuelve sin tocar una fila; con una relación anulada no vuelve, y no cambia nada.</summary>
    [Fact]
    public async Task AnularRelacionesFuturas_va_y_vuelve_con_datos_y_no_revierte_mientras_haya_una_anulada()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        context.Database.SetConnectionString(new SqlConnectionStringBuilder(Fixture.ConnectionString) { InitialCatalog = "MdmAnularRelaciones" }.ConnectionString);
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync("AuditoriaInmutable");
        // Las claves foráneas no: la restricción de las fechas sigue puesta.
        await context.Database.ExecuteSqlRawAsync("""
            ALTER TABLE [mdm].[PartyRelationships] NOCHECK CONSTRAINT [FK_PartyRelationships_FromPartyId];
            ALTER TABLE [mdm].[PartyRelationships] NOCHECK CONSTRAINT [FK_PartyRelationships_ToPartyId];
            """);
        Task<int> AddAsync(int status, string from, string? to) => context.Database.ExecuteSqlAsync($"""
            INSERT INTO [mdm].[PartyRelationships] ([Id], [TenantId], [FromPartyId], [ToPartyId], [KindCode], [StatusId], [ValidFrom], [ValidTo], [Version], [CreatedAt], [CreatedBy], [AuditTimeSpan])
            VALUES (NEWID(), NEWID(), NEWID(), NEWID(), 'PARENT_OF', {status}, {from}, {to}, 1, SYSDATETIMEOFFSET(), N'ana', N'')
            """);
        Task<List<string>> RowsAsync() => context.Database.SqlQueryRaw<string>(
            "SELECT CONCAT([StatusId], '/', [ValidFrom], '/', [ValidTo]) AS [Value] FROM [mdm].[PartyRelationships]").ToListAsync();
        Task<List<bool>> UntrustedAsync() => context.Database.SqlQueryRaw<bool>(
            "SELECT is_not_trusted AS [Value] FROM sys.check_constraints WHERE name = N'CK_PartyRelationships_Validity'").ToListAsync();
        var annul = () => AddAsync(2, "2027-03-01", "2027-02-28");
        await AddAsync(1, "2026-01-01", null);
        await AddAsync(2, "2026-01-01", "2026-01-01");
        await AddAsync(1, "2030-01-01", "2030-12-31");
        var before = await RowsAsync();
        (await annul.Should().ThrowAsync<SqlException>()).Which.Message.Should().Contain("CK_PartyRelationships_Validity");

        await migrator.MigrateAsync("AnularRelacionesFuturas");
        (await RowsAsync()).Should().BeEquivalentTo(before);
        (await UntrustedAsync()).Should().Equal(false);
        await annul.Should().NotThrowAsync();
        var revert = () => migrator.MigrateAsync("AuditoriaInmutable");
        (await revert.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(51000);
        (await RowsAsync()).Should().BeEquivalentTo([.. before, "2/2027-03-01/2027-02-28"]);
        await annul.Should().NotThrowAsync("la restricción nueva sigue puesta");

        await context.Database.ExecuteSqlRawAsync("DELETE FROM [mdm].[PartyRelationships] WHERE [ValidTo] < [ValidFrom]");
        await revert.Should().NotThrowAsync();
        (await RowsAsync()).Should().BeEquivalentTo(before);
        (await annul.Should().ThrowAsync<SqlException>()).Which.Message.Should().Contain("CK_PartyRelationships_Validity");
        await migrator.MigrateAsync("AnularRelacionesFuturas");
        (await RowsAsync()).Should().BeEquivalentTo(before);
    }

    private static Task<List<string>> OldTablesAsync(MdmDbContext context) => context.Database.SqlQueryRaw<string>(
        "SELECT name AS [Value] FROM sys.tables WHERE SCHEMA_NAME(schema_id) = N'mdm' AND name IN (N'Tenants', N'TenantBranches', N'BranchLifecycleEntries')").ToListAsync();

    [Fact]
    public async Task Los_instantes_se_guardan_con_precision_de_milisegundos()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();

        var scales = await context.Database.SqlQueryRaw<int>(
            "SELECT CAST(scale AS int) AS [Value] FROM sys.columns "
            + "WHERE object_id = OBJECT_ID(N'mdm.Parties') AND name IN (N'CreatedAt', N'UpdatedAt')").ToListAsync();

        scales.Should().Equal(3, 3);
    }
}

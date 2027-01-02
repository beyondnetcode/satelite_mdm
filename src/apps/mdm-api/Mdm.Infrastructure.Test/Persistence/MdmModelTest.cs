using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Test.Persistence;

/// <summary>
/// Contrato del esquema físico de MDM-001, comprobado sobre el modelo de EF Core. No abre conexión:
/// la cadena solo selecciona el proveedor. El esquema real lo prueba la suite de integración.
/// </summary>
public sealed class MdmModelTest : IDisposable
{
    private readonly MdmDbContext _context = new(
        new DbContextOptionsBuilder<MdmDbContext>().UseSqlServer("Server=nunca-se-conecta;Database=Mdm").Options);

    private IModel Model => _context.GetService<IDesignTimeModel>().Model;

    public void Dispose() => _context.Dispose();

    private IEntityType Entity<T>() => Model.FindEntityType(typeof(T))!;

    private static IIndex Index(IEntityType entity, string name) =>
        entity.GetIndexes().Single(i => i.GetDatabaseName() == name);

    [Theory]
    [InlineData(typeof(AuditEntryRecord), "AuditEntries")]
    [InlineData(typeof(PartyRecord), "Parties")]
    [InlineData(typeof(PartyIdentifierRecord), "PartyIdentifiers")]
    [InlineData(typeof(PartyRoleRecord), "PartyRoles")]
    [InlineData(typeof(PartyClassificationRecord), "PartyClassifications")]
    [InlineData(typeof(EstablishmentRecord), "Establishments")]
    [InlineData(typeof(EstablishmentPurposeRecord), "EstablishmentPurposes")]
    [InlineData(typeof(IdentifierSchemeRecord), "IdentifierSchemes")]
    [InlineData(typeof(PartyRoleTypeRecord), "PartyRoleTypes")]
    [InlineData(typeof(PartyClassificationSchemeRecord), "PartyClassificationSchemes")]
    [InlineData(typeof(PartyClassificationValueRecord), "PartyClassificationValues")]
    [InlineData(typeof(EstablishmentKindRecord), "EstablishmentKinds")]
    [InlineData(typeof(FillingSiteRecord), "FillingSites")]
    [InlineData(typeof(ExternalReferenceRecord), "ExternalReferences")]
    [InlineData(typeof(FillingZoneRecord), "FillingZones")]
    [InlineData(typeof(FillingSiteKindRecord), "FillingSiteKinds")]
    [InlineData(typeof(BusinessUnitRecord), "BusinessUnits")]
    [InlineData(typeof(PartyBusinessUnitRecord), "PartyBusinessUnits")]
    [InlineData(typeof(PartyBusinessUnitSystemRecord), "PartyBusinessUnitSystems")]
    [InlineData(typeof(PartyRelationshipRecord), "PartyRelationships")]
    [InlineData(typeof(RelationshipKindRecord), "RelationshipKinds")]
    [InlineData(typeof(RelationshipKindRoleTypeRecord), "RelationshipKindRoleTypes")]
    public void Las_tablas_viven_en_el_esquema_mdm_con_nombre_en_ingles_y_plural(Type record, string table)
    {
        var entity = Model.FindEntityType(record)!;

        entity.GetSchema().Should().Be("mdm");
        entity.GetTableName().Should().Be(table);
    }

    /// <summary>D-139: el modelo conoce el trigger, y EF deja de usar en esa tabla la cláusula OUTPUT, que SQL Server no admite con él.</summary>
    [Fact]
    public void La_pista_de_auditoria_declara_su_trigger_y_no_usa_la_clausula_output()
    {
        var entity = Entity<AuditEntryRecord>();

        entity.GetDeclaredTriggers().Select(t => t.GetDatabaseName()).Should().Equal("TR_AuditEntries_AppendOnly");
        entity.IsSqlOutputClauseUsed().Should().BeFalse();
    }

    [Theory]
    [InlineData(typeof(CurrencyRecord), "mdm_regional", "Currencies")]
    [InlineData(typeof(CountryRecord), "mdm_geo", "Countries")]
    [InlineData(typeof(CountrySettingsRecord), "mdm_regional", "CountrySettings")]
    [InlineData(typeof(CountrySettingsCurrencyRecord), "mdm_regional", "CountrySettingsCurrencies")]
    [InlineData(typeof(CountrySettingsTimeZoneRecord), "mdm_regional", "CountrySettingsTimeZones")]
    [InlineData(typeof(UnitOfMeasureRecord), "mdm", "UnitsOfMeasure")]
    [InlineData(typeof(UnitOfMeasureTaxCodeRecord), "mdm", "UnitOfMeasureTaxCodes")]
    [InlineData(typeof(ServiceCategoryRecord), "mdm", "ServiceCategories")]
    [InlineData(typeof(ServiceRecord), "mdm", "Services")]
    [InlineData(typeof(ServiceUsageRecord), "mdm", "ServiceUsages")]
    [InlineData(typeof(ServiceTaxTreatmentRecord), "mdm", "ServiceTaxTreatments")]
    [InlineData(typeof(ServiceUsageAssignmentRecord), "mdm", "ServiceUsageAssignments")]
    [InlineData(typeof(ServiceHistoryRecord), "mdm", "ServiceHistory")]
    [InlineData(typeof(TaxAffectationTypeRecord), "mdm", "TaxAffectationTypes")]
    [InlineData(typeof(DetractionCodeRecord), "mdm", "DetractionCodes")]
    [InlineData(typeof(DetractionRateRecord), "mdm", "DetractionRates")]
    [InlineData(typeof(AdditionalDataProfileRecord), "mdm", "AdditionalDataProfiles")]
    [InlineData(typeof(GeoPlaceRecord), "mdm_geo", "GeoPlaces")]
    [InlineData(typeof(GeoPlaceNameRecord), "mdm_geo", "GeoPlaceNames")]
    [InlineData(typeof(OfficialCodeRecord), "mdm_geo", "OfficialCodes")]
    [InlineData(typeof(CodeSchemeRecord), "mdm_geo", "CodeSchemes")]
    [InlineData(typeof(SourceLicenseRecord), "mdm_geo", "SourceLicenses")]
    [InlineData(typeof(CountryTerritorialSchemaRecord), "mdm_geo", "CountryTerritorialSchemas")]
    [InlineData(typeof(CountryTerritorialLevelRecord), "mdm_geo", "CountryTerritorialLevels")]
    [InlineData(typeof(TradeLocationFunctionRecord), "mdm_geo", "TradeLocationFunctions")]
    [InlineData(typeof(ImportBatchRecord), "mdm_geo", "ImportBatches")]
    [InlineData(typeof(ImportFileRecord), "mdm_geo", "ImportFiles")]
    [InlineData(typeof(ImportDiffRecord), "mdm_geo", "ImportDiffs")]
    [InlineData(typeof(OutboxMessageRecord), "mdm", "OutboxMessages")]
    public void Los_datos_de_referencia_viven_en_su_esquema(Type record, string schema, string table)
    {
        var entity = Model.FindEntityType(record)!;

        entity.GetSchema().Should().Be(schema);
        entity.GetTableName().Should().Be(table);
    }

    [Theory]
    [InlineData(typeof(CurrencyRecord))]
    [InlineData(typeof(CountryRecord))]
    [InlineData(typeof(CountrySettingsRecord))]
    [InlineData(typeof(UnitOfMeasureRecord))]
    [InlineData(typeof(GeoPlaceRecord))]
    [InlineData(typeof(CodeSchemeRecord))]
    [InlineData(typeof(SourceLicenseRecord))]
    [InlineData(typeof(CountryTerritorialSchemaRecord))]
    public void Los_datos_de_referencia_llevan_version_bigint_como_token_de_concurrencia(Type record)
    {
        var entity = Model.FindEntityType(record)!;

        entity.GetProperties().Where(p => p.IsConcurrencyToken).Select(p => p.Name).Should().Equal("Version");
        entity.FindProperty("Version")!.GetColumnType().Should().Be("bigint");
    }

    [Fact]
    public void El_factor_de_una_unidad_es_decimal_exacto()
    {
        Entity<UnitOfMeasureRecord>().FindProperty("Factor")!.GetColumnType().Should().Be("decimal(28,15)");
    }

    [Theory]
    [InlineData(typeof(PartyRecord))]
    [InlineData(typeof(LocationRecord))]
    [InlineData(typeof(ExternalSystemRecord))]
    [InlineData(typeof(TenantCompanyRecord))]
    [InlineData(typeof(ServiceRecord))]
    [InlineData(typeof(PartyRelationshipRecord))]
    [InlineData(typeof(BusinessUnitRecord))]
    [InlineData(typeof(RelationshipKindRecord))]
    public void Version_es_bigint_y_el_unico_token_de_concurrencia(Type record)
    {
        var entity = Model.FindEntityType(record)!;

        entity.GetProperties().Where(p => p.IsConcurrencyToken).Select(p => p.Name).Should().Equal("Version");
        entity.FindProperty("Version")!.GetColumnType().Should().Be("bigint");
        Entity<EstablishmentRecord>().GetProperties().Should().NotContain(p => p.IsConcurrencyToken, "la versión es la del socio");
    }

    [Fact]
    public void Los_identificadores_los_asigna_la_aplicacion()
    {
        foreach (var entity in new[] { Entity<PartyRecord>(), Entity<EstablishmentRecord>(), Entity<LocationRecord>(), Entity<AuditEntryRecord>() })
        {
            var id = entity.FindProperty("Id")!;
            id.GetColumnType().Should().Be("uniqueidentifier");
            id.ValueGenerated.Should().Be(ValueGenerated.Never);
        }
    }

    [Fact]
    public void Todo_instante_es_datetimeoffset_3()
    {
        var instants = new[]
        {
            (Entity<PartyRecord>(), "CreatedAt"), (Entity<PartyRecord>(), "UpdatedAt"),
            (Entity<LocationRecord>(), "CreatedAt"), (Entity<LocationRecord>(), "UpdatedAt"),
            (Entity<EstablishmentRecord>(), "ClosedAt"), (Entity<AuditEntryRecord>(), "OccurredAt"),
        };

        foreach (var (entity, name) in instants)
        {
            entity.FindProperty(name)!.GetColumnType().Should().Be("datetimeoffset(3)", $"{entity.GetTableName()}.{name}");
        }
    }

    [Fact]
    public void Ninguna_clave_foranea_borra_en_cascada()
    {
        var foreignKeys = Model.GetEntityTypes().SelectMany(e => e.GetForeignKeys()).ToList();

        foreignKeys.Should().HaveCount(101);
        // La región del tenant es parte de su proyección: EF la borra con él (Doukast.Tenancy.Projection).
        foreignKeys.Should().OnlyContain(fk => fk.DeleteBehavior == DeleteBehavior.NoAction || fk.GetConstraintName() == "FK_TenantRegion_tenant_TenantId");
        foreignKeys.Select(fk => fk.GetConstraintName()).Should().BeEquivalentTo(
            "FK_TenantCompanies_tenant_TenantId", "FK_TenantCompanies_PartyId", "FK_TenantRegion_tenant_TenantId",
            "FK_UnitOfMeasureTaxCodes_UnitId",
            "FK_Services_tenant_TenantId", "FK_Services_CategoryCode", "FK_Services_UnitOfMeasureCode", "FK_Services_AdditionalDataProfileCode",
            "FK_ServiceUsages_ServiceId", "FK_ServiceUsages_RequiredSupplierRoleTypeCode", "FK_ServiceHistory_ServiceId",
            "FK_ServiceTaxTreatments_Usage", "FK_ServiceTaxTreatments_TaxAffectationTypeCode", "FK_ServiceTaxTreatments_DetractionCode",
            "FK_ServiceUsageAssignments_BusinessUnitCode", "FK_ServiceUsageAssignments_PartyId", "FK_ServiceUsageAssignments_Usage",
            "FK_DetractionRates_DetractionCode",
            "FK_Locations_tenant_TenantId", "FK_Locations_TypeCode", "FK_Locations_GeoPlaceId", "FK_Locations_ParentLocationId", "FK_Locations_PointSourceCode",
            "FK_ExternalSystems_tenant_TenantId", "FK_ExternalSystemInstances_ExternalSystemId", "FK_ExternalSystemObjectTypes_ExternalSystemId",
            "FK_LocationIdentifiers_LocationId", "FK_Establishments_LocationId",
            "FK_Countries_Id", "FK_GeoPlaces_CountryPlaceId", "FK_GeoPlaces_ParentId", "FK_GeoPlaces_PointSourceLicenseId", "FK_TradeLocationFunctions_GeoPlaceId",
            "FK_ImportBatches_SourceLicenseId", "FK_ImportFiles_ImportId", "FK_ImportDiffs_ImportId", "FK_ImportDiffs_TargetPlaceId",
            "FK_SuccessionParticipants_SuccessionId", "FK_SuccessionParticipants_GeoPlaceId", "FK_SuccessionParticipants_NewParentId", "FK_SuccessionParticipants_PreviousParentId",
            "FK_GeoPlaceSuccessors_GeoPlaceId", "FK_GeoPlaceSuccessors_SuccessorId",
            "FK_SuccessionAddressReviews_SuccessionId", "FK_SuccessionAddressReviews_TargetPlaceId", "FK_SuccessionAddressReviews_tenant_TenantId",
            "FK_PostalZones_CountryPlaceId", "FK_PostalZones_SourceLicenseId", "FK_PostalZonePlaces_PostalZoneId", "FK_PostalZonePlaces_GeoPlaceId",
            "FK_GeoPlaceNames_GeoPlaceId", "FK_GeoPlaceNames_SourceLicenseId",
            "FK_OfficialCodes_GeoPlaceId", "FK_OfficialCodes_SchemeId", "FK_OfficialCodes_SourceLicenseId",
            "FK_CodeSchemes_CountryPlaceId", "FK_CodeSchemes_DefaultSourceLicenseId",
            "FK_CountryTerritorialSchemas_CountryId", "FK_CountryTerritorialLevels_CountryId", "FK_CountryTerritorialLevels_CanonicalSchemeId",
            "FK_AddressFormats_CountryId", "FK_AddressFormatFields_CountryId", "FK_Establishments_GeoPlaceId",
            "FK_CountrySettingsCurrencies_CountryCode", "FK_CountrySettingsCurrencies_CurrencyCode",
            "FK_CountrySettingsTimeZones_CountryCode",
            "FK_Parties_tenant_TenantId",
            "FK_PartyIdentifiers_PartyId", "FK_PartyIdentifiers_SchemeCode",
            "FK_PartyRoles_PartyId", "FK_PartyRoles_RoleTypeCode", "FK_PartyRoles_CompanyPartyId",
            "FK_PartyClassifications_PartyId", "FK_PartyClassifications_Value", "FK_PartyClassificationValues_SchemeCode",
            "FK_Establishments_PartyId", "FK_Establishments_KindCode", "FK_EstablishmentPurposes_EstablishmentId",
            "FK_ExternalReferences_ExternalSystemId", "FK_ExternalReferences_SystemInstance", "FK_ExternalReferences_ExternalObjectType",
            "FK_ExternalReferences_PartyId", "FK_ExternalReferences_EstablishmentId", "FK_ExternalReferences_PartyRoleId", "FK_ExternalReferences_ServiceId",
            "FK_FillingSites_PartyId", "FK_FillingSites_EstablishmentId", "FK_FillingSites_KindCode", "FK_FillingSites_LocationId", "FK_FillingZones_FillingSiteId",
            "FK_PartyBusinessUnits_PartyId", "FK_PartyBusinessUnits_PartyRoleId", "FK_PartyBusinessUnits_BusinessUnitCode",
            "FK_PartyBusinessUnitSystems_AssignmentId", "FK_PartyBusinessUnitSystems_ExternalSystemId", "FK_PartyBusinessUnitSystems_InstanceCode",
            "FK_PartyRelationships_FromPartyId", "FK_PartyRelationships_ToPartyId", "FK_PartyRelationships_KindCode",
            "FK_RelationshipKindRoleTypes_KindCode", "FK_RelationshipKindRoleTypes_RoleTypeCode");
    }

    /// <summary>D-074: cada tenant registra a sus socios; el RUC de uno no lo ve ni lo bloquea otro.</summary>
    [Fact]
    public void El_identificador_y_el_codigo_de_un_socio_y_el_de_un_servicio_son_unicos_por_tenant()
    {
        foreach (var (index, columns) in new[]
        {
            (Index(Entity<PartyIdentifierRecord>(), "UX_PartyIdentifiers_TenantId_Key"), new[] { "TenantId", "CountryCode", "SchemeCode", "Value" }),
            (Index(Entity<PartyRecord>(), "UX_Parties_TenantId_Code"), ["TenantId", "Code"]),
            (Index(Entity<ServiceRecord>(), "UX_Services_TenantId_Code"), ["TenantId", "Code"]),
        })
        {
            index.IsUnique.Should().BeTrue();
            index.GetFilter().Should().BeNull("un código o un identificador no se reutilizan");
            index.Properties.Select(p => p.Name).Should().Equal(columns);
        }
    }

    [Fact]
    public void Toda_tabla_con_datos_de_un_tenant_lleva_el_filtro_por_tenant()
    {
        var owned = Model.GetEntityTypes().Where(e => typeof(ITenantOwnedRecord).IsAssignableFrom(e.ClrType)).ToList();

        owned.Should().HaveCount(24);
        owned.Should().OnlyContain(e => e.GetDeclaredQueryFilters().Any(f => f.Key == MdmDbContext.TenantFilter));
    }

    [Fact]
    public void La_configuracion_regional_no_apunta_a_geografia_ni_al_reves()
    {
        var links = Model.GetEntityTypes().SelectMany(e => e.GetForeignKeys())
            .Select(fk => (From: fk.DeclaringEntityType.GetSchema(), To: fk.PrincipalEntityType.GetSchema()));

        links.Should().NotContain(l => l.From != l.To && (l.From == MdmDbContext.RegionalSchema || l.To == MdmDbContext.RegionalSchema));
    }

    [Fact]
    public void Todo_indice_y_restriccion_lleva_nombre_explicito_con_prefijo_convenido()
    {
        var indexNames = Model.GetEntityTypes().SelectMany(e => e.GetIndexes()).Select(i => i.GetDatabaseName()!).ToList();
        var keyNames = Model.GetEntityTypes().SelectMany(e => e.GetKeys()).Select(k => k.GetName()!).ToList();
        var checkNames = Model.GetEntityTypes().SelectMany(e => e.GetCheckConstraints()).Select(c => c.Name!).ToList();

        indexNames.Should().OnlyContain(n => n.StartsWith("UX_", StringComparison.Ordinal) || n.StartsWith("IX_", StringComparison.Ordinal));
        // AK_: la clave alterna de la proyección del tenant (SsmTenantParentId), principal de las FK de los datos de un tenant (D-033).
        keyNames.Should().OnlyContain(n => n.StartsWith("PK_", StringComparison.Ordinal) || n.StartsWith("AK_", StringComparison.Ordinal));
        checkNames.Should().NotBeEmpty().And.OnlyContain(n => n.StartsWith("CK_", StringComparison.Ordinal));
    }

    [Fact]
    public void Las_columnas_de_texto_con_unicidad_fijan_la_intercalacion()
    {
        Entity<PartyRecord>().FindProperty("Code")!.GetCollation().Should().Be(MdmDbContext.Collation);
        Entity<LocationRecord>().FindProperty("Code")!.GetCollation().Should().Be(MdmDbContext.Collation);
    }
}

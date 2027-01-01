using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>Los servicios de cada tenant con su historial, y los catálogos tributarios y de perfiles de la plataforma, con los del prototipo (G-741, D-111). Revertir se detiene si hay servicios guardados (G-786).</summary>
    public partial class Servicios : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_UnitsOfMeasure_Code",
                schema: "mdm",
                table: "UnitsOfMeasure");

            migrationBuilder.DropIndex(
                name: "UX_ServiceCategories_Code",
                schema: "mdm",
                table: "ServiceCategories");

            migrationBuilder.AddUniqueConstraint(
                name: "AK_UnitsOfMeasure_Code",
                schema: "mdm",
                table: "UnitsOfMeasure",
                column: "Code");

            migrationBuilder.AddUniqueConstraint(
                name: "AK_ServiceCategories_Code",
                schema: "mdm",
                table: "ServiceCategories",
                column: "Code");

            migrationBuilder.CreateTable(
                name: "AdditionalDataProfiles",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AdditionalDataProfiles", x => x.Code);
                    table.CheckConstraint("CK_AdditionalDataProfiles_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "DetractionCodes",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    CountryCode = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: false, collation: "Latin1_General_100_BIN2"),
                    OfficialCode = table.Column<string>(type: "varchar(10)", unicode: false, maxLength: 10, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Seeded = table.Column<bool>(type: "bit", nullable: false),
                    FirstActivatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    FirstActivatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DetractionCodes", x => x.Code);
                    table.UniqueConstraint("AK_DetractionCodes_CountryCode_Code", x => new { x.CountryCode, x.Code });
                    table.CheckConstraint("CK_DetractionCodes_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "TaxAffectationTypes",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    CountryCode = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: false, collation: "Latin1_General_100_BIN2"),
                    OfficialCode = table.Column<string>(type: "varchar(10)", unicode: false, maxLength: 10, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Seeded = table.Column<bool>(type: "bit", nullable: false),
                    FirstActivatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    FirstActivatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TaxAffectationTypes", x => x.Code);
                    table.UniqueConstraint("AK_TaxAffectationTypes_CountryCode_Code", x => new { x.CountryCode, x.Code });
                    table.CheckConstraint("CK_TaxAffectationTypes_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "Services",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(20)", unicode: false, maxLength: 20, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    InvoiceDescription = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    CategoryCode = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    UnitOfMeasureCode = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    AdditionalDataProfileCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: true, collation: "Latin1_General_100_BIN2"),
                    IsIntegratedLogisticsService = table.Column<bool>(type: "bit", nullable: false),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: true),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    ActivationPendingBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    ActivationPendingAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    ActivationPendingComment = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    FirstActivatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    ActivatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    ActivationRequestedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Services", x => x.Id);
                    table.UniqueConstraint("AK_Services_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_Services_ActivationPending", "([ActivationPendingBy] IS NULL AND [ActivationPendingAt] IS NULL AND [ActivationPendingComment] IS NULL) OR ([ActivationPendingBy] IS NOT NULL AND [ActivationPendingAt] IS NOT NULL AND [StatusId] = 1)");
                    table.CheckConstraint("CK_Services_FirstActivation", "([FirstActivatedAt] IS NULL AND [ActivatedBy] IS NULL AND [ActivationRequestedBy] IS NULL AND [StatusId] IN (1, 5)) OR ([FirstActivatedAt] IS NOT NULL AND [ActivatedBy] IS NOT NULL AND [ActivationRequestedBy] IS NOT NULL AND [ValidFrom] IS NOT NULL AND [ActivatedBy] <> [ActivationRequestedBy] AND [StatusId] NOT IN (1, 5))");
                    table.CheckConstraint("CK_Services_StatusId", "[StatusId] IN (1, 2, 3, 4, 5)");
                    table.CheckConstraint("CK_Services_Validity", "[ValidTo] IS NULL OR [ValidFrom] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.CheckConstraint("CK_Services_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_Services_AdditionalDataProfileCode",
                        column: x => x.AdditionalDataProfileCode,
                        principalSchema: "mdm",
                        principalTable: "AdditionalDataProfiles",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_Services_CategoryCode",
                        column: x => x.CategoryCode,
                        principalSchema: "mdm",
                        principalTable: "ServiceCategories",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_Services_UnitOfMeasureCode",
                        column: x => x.UnitOfMeasureCode,
                        principalSchema: "mdm",
                        principalTable: "UnitsOfMeasure",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_Services_tenant_TenantId",
                        column: x => x.TenantId,
                        principalSchema: "mdm",
                        principalTable: "tenant",
                        principalColumn: "SsmTenantParentId");
                });

            migrationBuilder.CreateTable(
                name: "DetractionRates",
                schema: "mdm",
                columns: table => new
                {
                    DetractionCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
                    RatePercent = table.Column<decimal>(type: "decimal(5,2)", precision: 5, scale: 2, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DetractionRates", x => new { x.DetractionCode, x.ValidFrom });
                    table.CheckConstraint("CK_DetractionRates_RatePercent", "[RatePercent] >= 0 AND [RatePercent] <= 100");
                    table.CheckConstraint("CK_DetractionRates_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.ForeignKey(
                        name: "FK_DetractionRates_DetractionCode",
                        column: x => x.DetractionCode,
                        principalSchema: "mdm",
                        principalTable: "DetractionCodes",
                        principalColumn: "Code");
                });

            migrationBuilder.CreateTable(
                name: "ServiceHistory",
                schema: "mdm",
                columns: table => new
                {
                    ServiceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EventType = table.Column<string>(type: "varchar(100)", unicode: false, maxLength: 100, nullable: false),
                    OccurredAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    Actor = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Comment = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    UsageKindId = table.Column<byte>(type: "tinyint", nullable: true),
                    TaxTreatmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServiceHistory", x => new { x.ServiceId, x.Version });
                    table.CheckConstraint("CK_ServiceHistory_UsageKindId", "[UsageKindId] IS NULL OR [UsageKindId] IN (1, 2)");
                    table.CheckConstraint("CK_ServiceHistory_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_ServiceHistory_ServiceId",
                        columns: x => new { x.TenantId, x.ServiceId },
                        principalSchema: "mdm",
                        principalTable: "Services",
                        principalColumns: new[] { "TenantId", "Id" });
                });

            migrationBuilder.CreateTable(
                name: "ServiceUsages",
                schema: "mdm",
                columns: table => new
                {
                    ServiceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    KindId = table.Column<byte>(type: "tinyint", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    RequiredSupplierRoleTypeCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: true, collation: "Latin1_General_100_BIN2"),
                    EverActivated = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServiceUsages", x => new { x.ServiceId, x.KindId });
                    table.UniqueConstraint("AK_ServiceUsages_TenantId_ServiceId_KindId", x => new { x.TenantId, x.ServiceId, x.KindId });
                    table.CheckConstraint("CK_ServiceUsages_KindId", "[KindId] IN (1, 2)");
                    table.CheckConstraint("CK_ServiceUsages_StatusId", "[StatusId] IN (1, 2)");
                    table.CheckConstraint("CK_ServiceUsages_SupplierRole", "[RequiredSupplierRoleTypeCode] IS NULL OR [KindId] = 2");
                    table.ForeignKey(
                        name: "FK_ServiceUsages_RequiredSupplierRoleTypeCode",
                        column: x => x.RequiredSupplierRoleTypeCode,
                        principalSchema: "mdm",
                        principalTable: "PartyRoleTypes",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_ServiceUsages_ServiceId",
                        columns: x => new { x.TenantId, x.ServiceId },
                        principalSchema: "mdm",
                        principalTable: "Services",
                        principalColumns: new[] { "TenantId", "Id" });
                });

            migrationBuilder.CreateTable(
                name: "ServiceTaxTreatments",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ServiceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    KindId = table.Column<byte>(type: "tinyint", nullable: false),
                    CountryCode = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: false, collation: "Latin1_General_100_BIN2"),
                    TaxAffectationTypeCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    DetractionCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: true, collation: "Latin1_General_100_BIN2"),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServiceTaxTreatments", x => x.Id);
                    table.CheckConstraint("CK_ServiceTaxTreatments_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.ForeignKey(
                        name: "FK_ServiceTaxTreatments_DetractionCode",
                        columns: x => new { x.CountryCode, x.DetractionCode },
                        principalSchema: "mdm",
                        principalTable: "DetractionCodes",
                        principalColumns: new[] { "CountryCode", "Code" });
                    table.ForeignKey(
                        name: "FK_ServiceTaxTreatments_TaxAffectationTypeCode",
                        columns: x => new { x.CountryCode, x.TaxAffectationTypeCode },
                        principalSchema: "mdm",
                        principalTable: "TaxAffectationTypes",
                        principalColumns: new[] { "CountryCode", "Code" });
                    table.ForeignKey(
                        name: "FK_ServiceTaxTreatments_Usage",
                        columns: x => new { x.TenantId, x.ServiceId, x.KindId },
                        principalSchema: "mdm",
                        principalTable: "ServiceUsages",
                        principalColumns: new[] { "TenantId", "ServiceId", "KindId" });
                });

            migrationBuilder.CreateIndex(
                name: "UX_DetractionCodes_CountryCode_OfficialCode",
                schema: "mdm",
                table: "DetractionCodes",
                columns: new[] { "CountryCode", "OfficialCode" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ServiceHistory_TenantId_ServiceId",
                schema: "mdm",
                table: "ServiceHistory",
                columns: new[] { "TenantId", "ServiceId" });

            migrationBuilder.CreateIndex(
                name: "IX_Services_AdditionalDataProfileCode",
                schema: "mdm",
                table: "Services",
                column: "AdditionalDataProfileCode");

            migrationBuilder.CreateIndex(
                name: "IX_Services_CategoryCode",
                schema: "mdm",
                table: "Services",
                column: "CategoryCode");

            migrationBuilder.CreateIndex(
                name: "IX_Services_TenantId_Name",
                schema: "mdm",
                table: "Services",
                columns: new[] { "TenantId", "Name" });

            migrationBuilder.CreateIndex(
                name: "IX_Services_UnitOfMeasureCode",
                schema: "mdm",
                table: "Services",
                column: "UnitOfMeasureCode");

            migrationBuilder.CreateIndex(
                name: "UX_Services_TenantId_Code",
                schema: "mdm",
                table: "Services",
                columns: new[] { "TenantId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ServiceTaxTreatments_DetractionCode",
                schema: "mdm",
                table: "ServiceTaxTreatments",
                columns: new[] { "CountryCode", "DetractionCode" });

            migrationBuilder.CreateIndex(
                name: "IX_ServiceTaxTreatments_TaxAffectationTypeCode",
                schema: "mdm",
                table: "ServiceTaxTreatments",
                columns: new[] { "CountryCode", "TaxAffectationTypeCode" });

            migrationBuilder.CreateIndex(
                name: "IX_ServiceTaxTreatments_TenantId_ServiceId_KindId",
                schema: "mdm",
                table: "ServiceTaxTreatments",
                columns: new[] { "TenantId", "ServiceId", "KindId" });

            migrationBuilder.CreateIndex(
                name: "IX_ServiceUsages_RequiredSupplierRoleTypeCode",
                schema: "mdm",
                table: "ServiceUsages",
                column: "RequiredSupplierRoleTypeCode");

            migrationBuilder.CreateIndex(
                name: "UX_TaxAffectationTypes_CountryCode_OfficialCode",
                schema: "mdm",
                table: "TaxAffectationTypes",
                columns: new[] { "CountryCode", "OfficialCode" },
                unique: true);

            ServiceTaxCatalogSeed.Insert(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Revertir borraría los servicios de los tenants con su historial: con alguno guardado, se detiene antes de borrar nada.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[Services])
                BEGIN;
                    THROW 51000, ''Hay servicios guardados en mdm.Services: consérvalos aparte o bórralos antes de revertir Servicios.'', 1;
                END;');
                """);

            migrationBuilder.DropTable(
                name: "DetractionRates",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "ServiceHistory",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "ServiceTaxTreatments",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "DetractionCodes",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "TaxAffectationTypes",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "ServiceUsages",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "Services",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "AdditionalDataProfiles",
                schema: "mdm");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_UnitsOfMeasure_Code",
                schema: "mdm",
                table: "UnitsOfMeasure");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_ServiceCategories_Code",
                schema: "mdm",
                table: "ServiceCategories");

            migrationBuilder.CreateIndex(
                name: "UX_UnitsOfMeasure_Code",
                schema: "mdm",
                table: "UnitsOfMeasure",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_ServiceCategories_Code",
                schema: "mdm",
                table: "ServiceCategories",
                column: "Code",
                unique: true);
        }
    }
}

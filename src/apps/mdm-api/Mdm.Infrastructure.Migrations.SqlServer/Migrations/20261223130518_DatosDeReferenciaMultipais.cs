using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>
    /// Monedas, países, configuración regional y unidades (D-068, D-069), con su carga inicial. La pista de auditoría
    /// admite además asientos de un país.
    /// </summary>
    public partial class DatosDeReferenciaMultipais : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "mdm_geo");

            migrationBuilder.AlterColumn<Guid>(
                name: "OrganizationId",
                schema: "mdm",
                table: "AuditEntries",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddColumn<Guid>(
                name: "CountryId",
                schema: "mdm",
                table: "AuditEntries",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Countries",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Alpha2 = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Alpha3 = table.Column<string>(type: "char(3)", unicode: false, fixedLength: true, maxLength: 3, nullable: false, collation: "Latin1_General_100_BIN2"),
                    NumericCode = table.Column<string>(type: "char(3)", unicode: false, fixedLength: true, maxLength: 3, nullable: false, collation: "Latin1_General_100_BIN2"),
                    OfficialName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    EnglishName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true, collation: "Latin1_General_100_CI_AS"),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: true),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Countries", x => x.Id);
                    table.CheckConstraint("CK_Countries_StatusId", "[StatusId] IN (1, 2, 3)");
                    table.CheckConstraint("CK_Countries_Validity", "[ValidTo] IS NULL OR [ValidFrom] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.CheckConstraint("CK_Countries_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "Currencies",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "char(3)", unicode: false, fixedLength: true, maxLength: 3, nullable: false, collation: "Latin1_General_100_BIN2"),
                    NumericCode = table.Column<string>(type: "char(3)", unicode: false, fixedLength: true, maxLength: 3, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    MinorUnits = table.Column<byte>(type: "tinyint", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Currencies", x => x.Id);
                    table.UniqueConstraint("AK_Currencies_Code", x => x.Code);
                    table.CheckConstraint("CK_Currencies_MinorUnits", "[MinorUnits] <= 4");
                    table.CheckConstraint("CK_Currencies_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "UnitsOfMeasure",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    UnEce20Code = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: true),
                    SunatCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: true),
                    DimensionId = table.Column<byte>(type: "tinyint", nullable: true),
                    MeasurementSystemId = table.Column<byte>(type: "tinyint", nullable: true),
                    ReferenceUnEce20Code = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: true),
                    Factor = table.Column<decimal>(type: "decimal(28,15)", precision: 28, scale: 15, nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UnitsOfMeasure", x => x.Id);
                    table.CheckConstraint("CK_UnitsOfMeasure_Conversion", "([Factor] IS NULL AND [ReferenceUnEce20Code] IS NULL) OR ([Factor] > 0 AND [ReferenceUnEce20Code] IS NOT NULL AND [DimensionId] IS NOT NULL)");
                    table.CheckConstraint("CK_UnitsOfMeasure_DimensionId", "[DimensionId] IS NULL OR [DimensionId] IN (1, 2, 3, 4, 5)");
                    table.CheckConstraint("CK_UnitsOfMeasure_MeasurementSystemId", "[MeasurementSystemId] IS NULL OR [MeasurementSystemId] IN (1, 2)");
                    table.CheckConstraint("CK_UnitsOfMeasure_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "CountryRegions",
                schema: "mdm_geo",
                columns: table => new
                {
                    CountryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FormatLocale = table.Column<string>(type: "varchar(35)", unicode: false, maxLength: 35, nullable: false),
                    MeasurementSystemId = table.Column<byte>(type: "tinyint", nullable: false),
                    WeekStart = table.Column<byte>(type: "tinyint", nullable: false),
                    ClockCycleId = table.Column<byte>(type: "tinyint", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CountryRegions", x => x.CountryId);
                    table.CheckConstraint("CK_CountryRegions_ClockCycleId", "[ClockCycleId] IN (1, 2)");
                    table.CheckConstraint("CK_CountryRegions_MeasurementSystemId", "[MeasurementSystemId] IN (1, 2)");
                    table.CheckConstraint("CK_CountryRegions_Version", "[Version] >= 1");
                    table.CheckConstraint("CK_CountryRegions_WeekStart", "[WeekStart] IN (1, 6, 7)");
                    table.ForeignKey(
                        name: "FK_CountryRegions_CountryId",
                        column: x => x.CountryId,
                        principalSchema: "mdm_geo",
                        principalTable: "Countries",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "CountryRegionCurrencies",
                schema: "mdm_geo",
                columns: table => new
                {
                    CountryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CurrencyCode = table.Column<string>(type: "char(3)", unicode: false, fixedLength: true, maxLength: 3, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Position = table.Column<byte>(type: "tinyint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CountryRegionCurrencies", x => new { x.CountryId, x.CurrencyCode });
                    table.ForeignKey(
                        name: "FK_CountryRegionCurrencies_CountryId",
                        column: x => x.CountryId,
                        principalSchema: "mdm_geo",
                        principalTable: "CountryRegions",
                        principalColumn: "CountryId");
                    table.ForeignKey(
                        name: "FK_CountryRegionCurrencies_CurrencyCode",
                        column: x => x.CurrencyCode,
                        principalSchema: "mdm_geo",
                        principalTable: "Currencies",
                        principalColumn: "Code");
                });

            migrationBuilder.CreateTable(
                name: "CountryRegionTimeZones",
                schema: "mdm_geo",
                columns: table => new
                {
                    CountryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TimeZone = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Position = table.Column<byte>(type: "tinyint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CountryRegionTimeZones", x => new { x.CountryId, x.TimeZone });
                    table.ForeignKey(
                        name: "FK_CountryRegionTimeZones_CountryId",
                        column: x => x.CountryId,
                        principalSchema: "mdm_geo",
                        principalTable: "CountryRegions",
                        principalColumn: "CountryId");
                });

            migrationBuilder.CreateIndex(
                name: "IX_AuditEntries_CountryId_OccurredAt",
                schema: "mdm",
                table: "AuditEntries",
                columns: new[] { "CountryId", "OccurredAt" },
                filter: "[CountryId] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AuditEntries_Subject",
                schema: "mdm",
                table: "AuditEntries",
                sql: "([OrganizationId] IS NOT NULL AND [CountryId] IS NULL) OR ([OrganizationId] IS NULL AND [CountryId] IS NOT NULL AND [BranchId] IS NULL)");

            migrationBuilder.CreateIndex(
                name: "UX_Countries_Alpha2",
                schema: "mdm_geo",
                table: "Countries",
                column: "Alpha2",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_Countries_Alpha3",
                schema: "mdm_geo",
                table: "Countries",
                column: "Alpha3",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_Countries_NumericCode",
                schema: "mdm_geo",
                table: "Countries",
                column: "NumericCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CountryRegionCurrencies_CurrencyCode",
                schema: "mdm_geo",
                table: "CountryRegionCurrencies",
                column: "CurrencyCode");

            migrationBuilder.CreateIndex(
                name: "UX_Currencies_NumericCode",
                schema: "mdm_geo",
                table: "Currencies",
                column: "NumericCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_UnitsOfMeasure_Code",
                schema: "mdm",
                table: "UnitsOfMeasure",
                column: "Code",
                unique: true);

            ReferenceSeed.Insert(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CountryRegionCurrencies",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "CountryRegionTimeZones",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "UnitsOfMeasure",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "Currencies",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "CountryRegions",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "Countries",
                schema: "mdm_geo");

            migrationBuilder.DropIndex(
                name: "IX_AuditEntries_CountryId_OccurredAt",
                schema: "mdm",
                table: "AuditEntries");

            migrationBuilder.DropCheckConstraint(
                name: "CK_AuditEntries_Subject",
                schema: "mdm",
                table: "AuditEntries");

            migrationBuilder.DropColumn(
                name: "CountryId",
                schema: "mdm",
                table: "AuditEntries");

            migrationBuilder.AlterColumn<Guid>(
                name: "OrganizationId",
                schema: "mdm",
                table: "AuditEntries",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: Guid.Empty,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);
        }
    }
}

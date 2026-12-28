using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class Ubicaciones : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "AddressLine1",
                schema: "mdm",
                table: "Establishments",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(200)",
                oldMaxLength: 200);

            migrationBuilder.AlterColumn<string>(
                name: "AddressCountryCode",
                schema: "mdm",
                table: "Establishments",
                type: "char(2)",
                unicode: false,
                fixedLength: true,
                maxLength: 2,
                nullable: true,
                collation: "Latin1_General_100_BIN2",
                oldClrType: typeof(string),
                oldType: "char(2)",
                oldUnicode: false,
                oldFixedLength: true,
                oldMaxLength: 2,
                oldCollation: "Latin1_General_100_BIN2");

            migrationBuilder.AddColumn<Guid>(
                name: "LocationId",
                schema: "mdm",
                table: "Establishments",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "LocationTypes",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LocationTypes", x => x.Code);
                    table.CheckConstraint("CK_LocationTypes_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "Locations",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    TypeCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    CountryCode = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: false, collation: "Latin1_General_100_BIN2"),
                    GeoPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ParentLocationId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    AddressLine1 = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    AddressLine2 = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    LocalityText = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    AdministrativeAreaText = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    PostalCode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    AddressReference = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Latitude = table.Column<decimal>(type: "decimal(9,7)", precision: 9, scale: 7, nullable: true),
                    Longitude = table.Column<decimal>(type: "decimal(10,7)", precision: 10, scale: 7, nullable: true),
                    ElevationMeters = table.Column<decimal>(type: "decimal(6,2)", precision: 6, scale: 2, nullable: true),
                    PointPrecisionId = table.Column<byte>(type: "tinyint", nullable: true),
                    PointSourceId = table.Column<byte>(type: "tinyint", nullable: true),
                    PointCapturedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Locations", x => x.Id);
                    table.UniqueConstraint("AK_Locations_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_Locations_AddressText", "[GeoPlaceId] IS NULL OR ([LocalityText] IS NULL AND [AdministrativeAreaText] IS NULL)");
                    table.CheckConstraint("CK_Locations_Parent", "[ParentLocationId] IS NULL OR [ParentLocationId] <> [Id]");
                    table.CheckConstraint("CK_Locations_Point", "([Latitude] IS NULL AND [Longitude] IS NULL AND [ElevationMeters] IS NULL AND [PointPrecisionId] IS NULL AND [PointSourceId] IS NULL AND [PointCapturedAt] IS NULL) OR ([Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180 AND [Longitude] IS NOT NULL AND [PointCapturedAt] IS NOT NULL AND [PointPrecisionId] IS NOT NULL AND [PointPrecisionId] IN (1, 2, 3, 4) AND [PointSourceId] IS NOT NULL AND [PointSourceId] IN (1, 2, 3))");
                    table.CheckConstraint("CK_Locations_Position", "[GeoPlaceId] IS NOT NULL OR [AddressLine1] IS NOT NULL OR [Latitude] IS NOT NULL");
                    table.CheckConstraint("CK_Locations_StatusId", "[StatusId] IN (1, 2)");
                    table.CheckConstraint("CK_Locations_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.CheckConstraint("CK_Locations_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_Locations_GeoPlaceId",
                        column: x => x.GeoPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Locations_ParentLocationId",
                        columns: x => new { x.TenantId, x.ParentLocationId },
                        principalSchema: "mdm",
                        principalTable: "Locations",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_Locations_TypeCode",
                        column: x => x.TypeCode,
                        principalSchema: "mdm",
                        principalTable: "LocationTypes",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_Locations_tenant_TenantId",
                        column: x => x.TenantId,
                        principalSchema: "mdm",
                        principalTable: "tenant",
                        principalColumn: "SsmTenantParentId");
                });

            migrationBuilder.CreateTable(
                name: "LocationIdentifiers",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LocationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Scheme = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Value = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    ExternalSystemId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LocationIdentifiers", x => x.Id);
                    table.CheckConstraint("CK_LocationIdentifiers_ExternalSystem", "([Scheme] = 'ERP' AND [ExternalSystemId] IS NOT NULL) OR ([Scheme] <> 'ERP' AND [ExternalSystemId] IS NULL)");
                    table.CheckConstraint("CK_LocationIdentifiers_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.ForeignKey(
                        name: "FK_LocationIdentifiers_LocationId",
                        columns: x => new { x.TenantId, x.LocationId },
                        principalSchema: "mdm",
                        principalTable: "Locations",
                        principalColumns: new[] { "TenantId", "Id" });
                });

            migrationBuilder.CreateIndex(
                name: "IX_Establishments_TenantId_LocationId",
                schema: "mdm",
                table: "Establishments",
                columns: new[] { "TenantId", "LocationId" });

            migrationBuilder.AddCheckConstraint(
                name: "CK_Establishments_Location",
                schema: "mdm",
                table: "Establishments",
                sql: "([LocationId] IS NULL AND [AddressLine1] IS NOT NULL AND [AddressCountryCode] IS NOT NULL) OR ([LocationId] IS NOT NULL AND [AddressLine1] IS NULL AND [AddressLine2] IS NULL AND [AddressCountryCode] IS NULL AND [GeoPlaceId] IS NULL AND [LocalityText] IS NULL AND [AdministrativeAreaText] IS NULL AND [PostalCode] IS NULL AND [AddressReference] IS NULL)");

            migrationBuilder.CreateIndex(
                name: "IX_LocationIdentifiers_TenantId_LocationId",
                schema: "mdm",
                table: "LocationIdentifiers",
                columns: new[] { "TenantId", "LocationId" });

            migrationBuilder.CreateIndex(
                name: "UX_LocationIdentifiers_TenantId_Key",
                schema: "mdm",
                table: "LocationIdentifiers",
                columns: new[] { "TenantId", "Scheme", "Value", "ExternalSystemId" },
                unique: true,
                filter: "[ValidTo] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Locations_GeoPlaceId",
                schema: "mdm",
                table: "Locations",
                column: "GeoPlaceId");

            migrationBuilder.CreateIndex(
                name: "IX_Locations_TenantId_GeoPlaceId",
                schema: "mdm",
                table: "Locations",
                columns: new[] { "TenantId", "GeoPlaceId" });

            migrationBuilder.CreateIndex(
                name: "IX_Locations_TenantId_ParentLocationId",
                schema: "mdm",
                table: "Locations",
                columns: new[] { "TenantId", "ParentLocationId" });

            migrationBuilder.CreateIndex(
                name: "IX_Locations_TenantId_Point",
                schema: "mdm",
                table: "Locations",
                columns: new[] { "TenantId", "Latitude", "Longitude" });

            migrationBuilder.CreateIndex(
                name: "IX_Locations_TypeCode",
                schema: "mdm",
                table: "Locations",
                column: "TypeCode");

            migrationBuilder.CreateIndex(
                name: "UX_Locations_TenantId_Code",
                schema: "mdm",
                table: "Locations",
                columns: new[] { "TenantId", "Code" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_Establishments_LocationId",
                schema: "mdm",
                table: "Establishments",
                columns: new[] { "TenantId", "LocationId" },
                principalSchema: "mdm",
                principalTable: "Locations",
                principalColumns: new[] { "TenantId", "Id" });

            LocationSeed.Insert(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // La dirección de una sede con ubicación está allí: deshacer la perdería. Se detiene antes de borrar nada.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[Locations])
                BEGIN;
                    THROW 51000, ''Hay ubicaciones guardadas: retíralas antes de deshacer Ubicaciones.'', 1;
                END;');
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_Establishments_LocationId",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.DropTable(
                name: "LocationIdentifiers",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "Locations",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "LocationTypes",
                schema: "mdm");

            migrationBuilder.DropIndex(
                name: "IX_Establishments_TenantId_LocationId",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Establishments_Location",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.DropColumn(
                name: "LocationId",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.AlterColumn<string>(
                name: "AddressLine1",
                schema: "mdm",
                table: "Establishments",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: false,
                defaultValue: "",
                oldClrType: typeof(string),
                oldType: "nvarchar(200)",
                oldMaxLength: 200,
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "AddressCountryCode",
                schema: "mdm",
                table: "Establishments",
                type: "char(2)",
                unicode: false,
                fixedLength: true,
                maxLength: 2,
                nullable: false,
                defaultValue: "",
                collation: "Latin1_General_100_BIN2",
                oldClrType: typeof(string),
                oldType: "char(2)",
                oldUnicode: false,
                oldFixedLength: true,
                oldMaxLength: 2,
                oldNullable: true,
                oldCollation: "Latin1_General_100_BIN2");
        }
    }
}

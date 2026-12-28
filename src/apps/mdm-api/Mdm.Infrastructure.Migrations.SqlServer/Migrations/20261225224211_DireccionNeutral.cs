using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class DireccionNeutral : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // ADR-MDM-002 D12: el cambio es directo porque no hay direcciones guardadas. Si las hubiera, se detiene antes de borrar nada.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[Establishments] WHERE COALESCE([Ubigeo], [Department], [Province], [District]) IS NOT NULL)
                BEGIN;
                    THROW 51000, ''Hay sedes con departamento, provincia, distrito o ubigeo guardados: enlázalas a su lugar antes de aplicar DireccionNeutral.'', 1;
                END;');
                """);

            migrationBuilder.DropColumn(
                name: "Department",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.DropColumn(
                name: "Ubigeo",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.DropColumn(
                name: "Province",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.AddColumn<string>(
                name: "LocalityText",
                schema: "mdm",
                table: "Establishments",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.DropColumn(
                name: "District",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.AddColumn<string>(
                name: "AdministrativeAreaText",
                schema: "mdm",
                table: "Establishments",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "GeoPlaceId",
                schema: "mdm",
                table: "Establishments",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "AddressFormats",
                schema: "mdm_geo",
                columns: table => new
                {
                    CountryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AddressFormats", x => x.CountryId);
                    table.CheckConstraint("CK_AddressFormats_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_AddressFormats_CountryId",
                        column: x => x.CountryId,
                        principalSchema: "mdm_geo",
                        principalTable: "Countries",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "AddressFormatFields",
                schema: "mdm_geo",
                columns: table => new
                {
                    CountryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FieldId = table.Column<byte>(type: "tinyint", nullable: false),
                    LineNumber = table.Column<byte>(type: "tinyint", nullable: false),
                    Position = table.Column<byte>(type: "tinyint", nullable: false),
                    IsRequired = table.Column<bool>(type: "bit", nullable: false),
                    Label = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_CI_AS")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AddressFormatFields", x => new { x.CountryId, x.FieldId });
                    table.CheckConstraint("CK_AddressFormatFields_FieldId", "[FieldId] IN (1, 2, 3, 4, 5)");
                    table.CheckConstraint("CK_AddressFormatFields_LineNumber", "[LineNumber] >= 1 AND [Position] >= 1");
                    table.ForeignKey(
                        name: "FK_AddressFormatFields_CountryId",
                        column: x => x.CountryId,
                        principalSchema: "mdm_geo",
                        principalTable: "AddressFormats",
                        principalColumn: "CountryId");
                });

            migrationBuilder.CreateIndex(
                name: "IX_Establishments_GeoPlaceId",
                schema: "mdm",
                table: "Establishments",
                column: "GeoPlaceId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Establishments_AddressText",
                schema: "mdm",
                table: "Establishments",
                sql: "[GeoPlaceId] IS NULL OR ([LocalityText] IS NULL AND [AdministrativeAreaText] IS NULL)");

            migrationBuilder.CreateIndex(
                name: "UX_AddressFormatFields_CountryId_Line_Position",
                schema: "mdm_geo",
                table: "AddressFormatFields",
                columns: new[] { "CountryId", "LineNumber", "Position" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_Establishments_GeoPlaceId",
                schema: "mdm",
                table: "Establishments",
                column: "GeoPlaceId",
                principalSchema: "mdm_geo",
                principalTable: "GeoPlaces",
                principalColumn: "Id");

            GeographySeed.InsertAddressFormats(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Establishments_GeoPlaceId",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.DropTable(
                name: "AddressFormatFields",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "AddressFormats",
                schema: "mdm_geo");

            migrationBuilder.DropIndex(
                name: "IX_Establishments_GeoPlaceId",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Establishments_AddressText",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.DropColumn(
                name: "GeoPlaceId",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.DropColumn(
                name: "LocalityText",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.AddColumn<string>(
                name: "Province",
                schema: "mdm",
                table: "Establishments",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.DropColumn(
                name: "AdministrativeAreaText",
                schema: "mdm",
                table: "Establishments");

            migrationBuilder.AddColumn<string>(
                name: "District",
                schema: "mdm",
                table: "Establishments",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Department",
                schema: "mdm",
                table: "Establishments",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Ubigeo",
                schema: "mdm",
                table: "Establishments",
                type: "char(6)",
                unicode: false,
                fixedLength: true,
                maxLength: 6,
                nullable: true);
        }
    }
}

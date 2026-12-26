using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class Geocodificacion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_SourceLicenses_Code",
                schema: "mdm_geo",
                table: "SourceLicenses");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Locations_Point",
                schema: "mdm",
                table: "Locations");

            migrationBuilder.AddColumn<bool>(
                name: "PermitsStorage",
                schema: "mdm_geo",
                table: "SourceLicenses",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "PointSourceCode",
                schema: "mdm",
                table: "Locations",
                type: "varchar(20)",
                unicode: false,
                maxLength: 20,
                nullable: true,
                collation: "Latin1_General_100_BIN2");

            migrationBuilder.AddUniqueConstraint(
                name: "AK_SourceLicenses_Code",
                schema: "mdm_geo",
                table: "SourceLicenses",
                column: "Code");

            migrationBuilder.AddCheckConstraint(
                name: "CK_SourceLicenses_Storage",
                schema: "mdm_geo",
                table: "SourceLicenses",
                sql: "[PermitsStorage] = 0 OR ([ConfirmedOn] IS NOT NULL AND [EvidenceRef] IS NOT NULL)");

            migrationBuilder.CreateIndex(
                name: "IX_Locations_PointSourceCode",
                schema: "mdm",
                table: "Locations",
                column: "PointSourceCode");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Locations_Point",
                schema: "mdm",
                table: "Locations",
                sql: "([Latitude] IS NULL AND [Longitude] IS NULL AND [ElevationMeters] IS NULL AND [PointPrecisionId] IS NULL AND [PointSourceId] IS NULL AND [PointSourceCode] IS NULL AND [PointCapturedAt] IS NULL) OR ([Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180 AND [Longitude] IS NOT NULL AND [PointCapturedAt] IS NOT NULL AND [PointPrecisionId] IS NOT NULL AND [PointPrecisionId] IN (1, 2, 3, 4) AND [PointSourceId] IS NOT NULL AND [PointSourceId] IN (1, 2, 3, 4) AND (([PointSourceId] = 4 AND [PointSourceCode] IS NOT NULL) OR ([PointSourceId] <> 4 AND [PointSourceCode] IS NULL)))");

            migrationBuilder.AddForeignKey(
                name: "FK_Locations_PointSourceCode",
                schema: "mdm",
                table: "Locations",
                column: "PointSourceCode",
                principalSchema: "mdm_geo",
                principalTable: "SourceLicenses",
                principalColumn: "Code");

            GeographySeed.InsertGeocoder(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // El esquema anterior no guarda de quién es un punto geocodificado: antes de perder su licencia, se detiene.
            migrationBuilder.Sql(
                """
                IF EXISTS (SELECT 1 FROM [mdm].[Locations] WHERE [PointSourceId] = 4)
                    THROW 50000, 'Hay puntos geocodificados: el esquema anterior no puede guardar su fuente.', 1;
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_Locations_PointSourceCode",
                schema: "mdm",
                table: "Locations");

            migrationBuilder.Sql("DELETE FROM [mdm_geo].[SourceLicenses] WHERE [Code] = 'AMAZON_LOCATION';");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_SourceLicenses_Code",
                schema: "mdm_geo",
                table: "SourceLicenses");

            migrationBuilder.DropCheckConstraint(
                name: "CK_SourceLicenses_Storage",
                schema: "mdm_geo",
                table: "SourceLicenses");

            migrationBuilder.DropIndex(
                name: "IX_Locations_PointSourceCode",
                schema: "mdm",
                table: "Locations");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Locations_Point",
                schema: "mdm",
                table: "Locations");

            migrationBuilder.DropColumn(
                name: "PermitsStorage",
                schema: "mdm_geo",
                table: "SourceLicenses");

            migrationBuilder.DropColumn(
                name: "PointSourceCode",
                schema: "mdm",
                table: "Locations");

            migrationBuilder.CreateIndex(
                name: "UX_SourceLicenses_Code",
                schema: "mdm_geo",
                table: "SourceLicenses",
                column: "Code",
                unique: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_Locations_Point",
                schema: "mdm",
                table: "Locations",
                sql: "([Latitude] IS NULL AND [Longitude] IS NULL AND [ElevationMeters] IS NULL AND [PointPrecisionId] IS NULL AND [PointSourceId] IS NULL AND [PointCapturedAt] IS NULL) OR ([Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180 AND [Longitude] IS NOT NULL AND [PointCapturedAt] IS NOT NULL AND [PointPrecisionId] IS NOT NULL AND [PointPrecisionId] IN (1, 2, 3, 4) AND [PointSourceId] IS NOT NULL AND [PointSourceId] IN (1, 2, 3))");
        }
    }
}

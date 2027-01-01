using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class EstadosUneceQueFaltaban : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_GeoPlaces_Trade",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropCheckConstraint(
                name: "CK_GeoPlaces_UneceStatusId",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.AddCheckConstraint(
                name: "CK_GeoPlaces_Trade",
                schema: "mdm_geo",
                table: "GeoPlaces",
                sql: "([TypeId] = 4 AND [TradeOriginId] IS NOT NULL) OR ([TypeId] <> 4 AND [UneceStatusId] IS NULL AND [UneceStatusDate] IS NULL AND [IataCode] IS NULL AND [TradeOriginId] IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_GeoPlaces_UneceStatusId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                sql: "[UneceStatusId] IN (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // El esquema anterior no admite estos puertos, y darles otro estado sería inventar lo que dice UNECE: se detiene. En EXEC, porque un
            // script idempotente analiza también las migraciones que no aplica.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm_geo].[GeoPlaces] WHERE [UneceStatusId] IN (12, 13, 14) OR ([TypeId] = 4 AND [UneceStatusId] IS NULL))
                BEGIN;
                    THROW 51000, ''Hay puertos con estado UNECE RR, QQ o UR, o sin estado: el esquema anterior no los admite.'', 1;
                END;')
                """);

            migrationBuilder.DropCheckConstraint(
                name: "CK_GeoPlaces_Trade",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropCheckConstraint(
                name: "CK_GeoPlaces_UneceStatusId",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.AddCheckConstraint(
                name: "CK_GeoPlaces_Trade",
                schema: "mdm_geo",
                table: "GeoPlaces",
                sql: "([TypeId] = 4 AND [UneceStatusId] IS NOT NULL AND [TradeOriginId] IS NOT NULL) OR ([TypeId] <> 4 AND [UneceStatusId] IS NULL AND [UneceStatusDate] IS NULL AND [IataCode] IS NULL AND [TradeOriginId] IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_GeoPlaces_UneceStatusId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                sql: "[UneceStatusId] IN (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)");
        }
    }
}

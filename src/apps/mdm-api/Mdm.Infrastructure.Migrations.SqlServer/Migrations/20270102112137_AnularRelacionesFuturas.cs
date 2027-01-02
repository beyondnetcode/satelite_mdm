using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>
    /// Una relación terminada admite como «hasta» el día anterior a su «desde»: se anuló antes de empezar (D-141, G-800), como las unidades de
    /// negocio. Solo ensancha la restricción: toda fila que ya había la cumple y la versión anterior funciona con ella.
    /// </summary>
    public partial class AnularRelacionesFuturas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_PartyRelationships_Validity",
                schema: "mdm",
                table: "PartyRelationships");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PartyRelationships_Validity",
                schema: "mdm",
                table: "PartyRelationships",
                sql: "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom] OR ([StatusId] = 2 AND [ValidTo] = DATEADD(day, -1, [ValidFrom]))");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // La restricción anterior no admite las anuladas: se detiene antes de tocar nada, sin cambiarles la fecha ni borrarlas.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[PartyRelationships] WHERE [ValidTo] < [ValidFrom])
                BEGIN;
                    THROW 51000, ''Hay relaciones anuladas antes de empezar: deja puesta esta migración, la versión anterior funciona con ella.'', 1;
                END;')
                """);

            migrationBuilder.DropCheckConstraint(
                name: "CK_PartyRelationships_Validity",
                schema: "mdm",
                table: "PartyRelationships");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PartyRelationships_Validity",
                schema: "mdm",
                table: "PartyRelationships",
                sql: "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
        }
    }
}

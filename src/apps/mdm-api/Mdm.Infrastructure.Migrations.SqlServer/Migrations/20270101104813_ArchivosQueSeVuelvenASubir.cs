using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class ArchivosQueSeVuelvenASubir : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_ImportBatches_Source_Sha256_Open",
                schema: "mdm_geo",
                table: "ImportBatches");

            migrationBuilder.CreateIndex(
                name: "UX_ImportBatches_Source_Sha256_Open",
                schema: "mdm_geo",
                table: "ImportBatches",
                columns: new[] { "SourceLicenseId", "FileSha256" },
                unique: true,
                filter: "[StatusId] <> 4 AND [StatusId] <> 7 AND [StatusId] <> 8 AND [StatusId] <> 9");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // El índice anterior no admite un archivo cargado dos veces, y borrar uno de sus lotes perdería lo que se decidió: se detiene. En
            // EXEC, porque un script idempotente analiza también las migraciones que no aplica.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm_geo].[ImportBatches] WHERE [StatusId] NOT IN (4, 9) GROUP BY [SourceLicenseId], [FileSha256] HAVING COUNT(*) > 1)
                BEGIN;
                    THROW 51000, ''Hay archivos de importación cargados más de una vez: el índice anterior no los admite.'', 1;
                END;')
                """);

            migrationBuilder.DropIndex(
                name: "UX_ImportBatches_Source_Sha256_Open",
                schema: "mdm_geo",
                table: "ImportBatches");

            migrationBuilder.CreateIndex(
                name: "UX_ImportBatches_Source_Sha256_Open",
                schema: "mdm_geo",
                table: "ImportBatches",
                columns: new[] { "SourceLicenseId", "FileSha256" },
                unique: true,
                filter: "[StatusId] <> 4 AND [StatusId] <> 9");
        }
    }
}

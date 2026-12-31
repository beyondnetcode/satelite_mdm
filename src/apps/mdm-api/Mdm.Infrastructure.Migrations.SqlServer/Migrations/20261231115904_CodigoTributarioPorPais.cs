using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>El código SUNAT de la unidad pasa de columna a su tabla, con un código por país; el que había queda como el de Perú (G-730).</summary>
    public partial class CodigoTributarioPorPais : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "UnitOfMeasureTaxCodes",
                schema: "mdm",
                columns: table => new
                {
                    UnitId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CountryCode = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Code = table.Column<string>(type: "varchar(10)", unicode: false, maxLength: 10, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UnitOfMeasureTaxCodes", x => new { x.UnitId, x.CountryCode });
                    table.ForeignKey(
                        name: "FK_UnitOfMeasureTaxCodes_UnitId",
                        column: x => x.UnitId,
                        principalSchema: "mdm",
                        principalTable: "UnitsOfMeasure",
                        principalColumn: "Id");
                });

            // EF quitaba la columna sin copiarla. El catálogo 03 de SUNAT es el de Perú.
            // EXEC: el lote se compila aparte y no falla en un guion que se repite cuando la columna ya no está.
            migrationBuilder.Sql(
                """
                EXEC(N'INSERT INTO [mdm].[UnitOfMeasureTaxCodes] ([UnitId], [CountryCode], [Code])
                SELECT [Id], ''PE'', [SunatCode] FROM [mdm].[UnitsOfMeasure] WHERE [SunatCode] IS NOT NULL;');
                """);

            migrationBuilder.DropColumn(
                name: "SunatCode",
                schema: "mdm",
                table: "UnitsOfMeasure");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // La columna antigua solo admite el código de Perú, de hasta 3 caracteres: con otros, revertir los perdería.
            migrationBuilder.Sql(
                """
                IF EXISTS (SELECT 1 FROM [mdm].[UnitOfMeasureTaxCodes] WHERE [CountryCode] <> 'PE' OR LEN([Code]) > 3)
                    THROW 51000, N'Hay códigos tributarios que la columna SunatCode no puede guardar (otro país o más de 3 caracteres). Resuélvelos antes de revertir: esta migración los borraría.', 1;
                """);

            migrationBuilder.AddColumn<string>(
                name: "SunatCode",
                schema: "mdm",
                table: "UnitsOfMeasure",
                type: "varchar(3)",
                unicode: false,
                maxLength: 3,
                nullable: true);

            migrationBuilder.Sql(
                """
                EXEC(N'UPDATE u SET u.[SunatCode] = t.[Code]
                FROM [mdm].[UnitsOfMeasure] u JOIN [mdm].[UnitOfMeasureTaxCodes] t ON t.[UnitId] = u.[Id];');
                """);

            migrationBuilder.DropTable(
                name: "UnitOfMeasureTaxCodes",
                schema: "mdm");
        }
    }
}

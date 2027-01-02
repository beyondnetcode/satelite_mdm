using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>
    /// Quién contrastó cada código tributario y qué valores había antes y después de cambiarlo (D-135), y los nombres que el negocio confirmó para
    /// las unidades de negocio y los tipos de lugar de llenado (D-136). Solo añade columnas que admiten nulo: la versión anterior funciona con ella.
    /// </summary>
    public partial class ContrasteYValoresDeTributos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "VerifiedAt",
                schema: "mdm",
                table: "TaxAffectationTypes",
                type: "datetimeoffset(3)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "VerifiedBy",
                schema: "mdm",
                table: "TaxAffectationTypes",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "VerifiedVersion",
                schema: "mdm",
                table: "TaxAffectationTypes",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "VerifiedAt",
                schema: "mdm",
                table: "DetractionCodes",
                type: "datetimeoffset(3)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "VerifiedBy",
                schema: "mdm",
                table: "DetractionCodes",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "VerifiedVersion",
                schema: "mdm",
                table: "DetractionCodes",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SubjectCode",
                schema: "mdm",
                table: "AuditEntries",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ValuesAfter",
                schema: "mdm",
                table: "AuditEntries",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ValuesBefore",
                schema: "mdm",
                table: "AuditEntries",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_TaxAffectationTypes_Verification",
                schema: "mdm",
                table: "TaxAffectationTypes",
                sql: "([VerifiedAt] IS NULL AND [VerifiedBy] IS NULL AND [VerifiedVersion] IS NULL) OR ([VerifiedAt] IS NOT NULL AND [VerifiedBy] IS NOT NULL AND [VerifiedVersion] IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_DetractionCodes_Verification",
                schema: "mdm",
                table: "DetractionCodes",
                sql: "([VerifiedAt] IS NULL AND [VerifiedBy] IS NULL AND [VerifiedVersion] IS NULL) OR ([VerifiedAt] IS NOT NULL AND [VerifiedBy] IS NOT NULL AND [VerifiedVersion] IS NOT NULL)");

            ConfirmedNamesSeed.Apply(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Los asientos no se borran (ADR-0016), y quitar las columnas perdería lo que solo está en ellas: se detiene. En EXEC, porque un script
            // idempotente analiza también las migraciones que no aplica.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[AuditEntries] WHERE [ValuesAfter] IS NOT NULL)
                    OR EXISTS (SELECT 1 FROM [mdm].[TaxAffectationTypes] WHERE [VerifiedAt] IS NOT NULL)
                    OR EXISTS (SELECT 1 FROM [mdm].[DetractionCodes] WHERE [VerifiedAt] IS NOT NULL)
                BEGIN;
                    THROW 51000, ''Hay cambios de códigos tributarios con sus valores guardados, o códigos contrastados: deja puesta esta migración, la versión anterior funciona con ella.'', 1;
                END;')
                """);

            ConfirmedNamesSeed.Revert(migrationBuilder);

            migrationBuilder.DropCheckConstraint(
                name: "CK_TaxAffectationTypes_Verification",
                schema: "mdm",
                table: "TaxAffectationTypes");

            migrationBuilder.DropCheckConstraint(
                name: "CK_DetractionCodes_Verification",
                schema: "mdm",
                table: "DetractionCodes");

            migrationBuilder.DropColumn(
                name: "VerifiedAt",
                schema: "mdm",
                table: "TaxAffectationTypes");

            migrationBuilder.DropColumn(
                name: "VerifiedBy",
                schema: "mdm",
                table: "TaxAffectationTypes");

            migrationBuilder.DropColumn(
                name: "VerifiedVersion",
                schema: "mdm",
                table: "TaxAffectationTypes");

            migrationBuilder.DropColumn(
                name: "VerifiedAt",
                schema: "mdm",
                table: "DetractionCodes");

            migrationBuilder.DropColumn(
                name: "VerifiedBy",
                schema: "mdm",
                table: "DetractionCodes");

            migrationBuilder.DropColumn(
                name: "VerifiedVersion",
                schema: "mdm",
                table: "DetractionCodes");

            migrationBuilder.DropColumn(
                name: "SubjectCode",
                schema: "mdm",
                table: "AuditEntries");

            migrationBuilder.DropColumn(
                name: "ValuesAfter",
                schema: "mdm",
                table: "AuditEntries");

            migrationBuilder.DropColumn(
                name: "ValuesBefore",
                schema: "mdm",
                table: "AuditEntries");
        }
    }
}

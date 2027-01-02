using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class BorradosDeTenantPendientes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "TenantErasures",
                schema: "mdm",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedUntil = table.Column<DateTimeOffset>(type: "datetimeoffset(7)", nullable: true),
                    RequestedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    Attempts = table.Column<int>(type: "int", nullable: false),
                    NextAttemptAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    LastError = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    LastProgressAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TenantErasures", x => x.TenantId);
                    table.CheckConstraint("CK_TenantErasures_Revision", "[Revision] >= 1");
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Con un borrado a medias, el código anterior abriría el tenant y nadie lo terminaría (D-127): se detiene. En EXEC, porque un script
            // idempotente analiza también las migraciones que no aplica.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[TenantErasures])
                BEGIN;
                    THROW 51000, ''Hay borrados de datos de un tenant sin terminar: espera a que acaben antes de volver atrás.'', 1;
                END;')
                """);

            migrationBuilder.DropTable(
                name: "TenantErasures",
                schema: "mdm");
        }
    }
}

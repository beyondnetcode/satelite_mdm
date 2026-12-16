using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class AislamientoPorTenantYAuditoria : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "OwnerTenantId",
                schema: "mdm",
                table: "Tenants",
                type: "uniqueidentifier",
                nullable: false,
                // Las filas previas quedan sin dueño (Guid.Empty): el filtro por tenant no las muestra a nadie
                // hasta asignarlas (falla cerrado, G-666). mdm-api no está desplegada: no hay datos reales.
                defaultValue: Guid.Empty);

            migrationBuilder.CreateTable(
                name: "AuditEntries",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerTenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BranchId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ActorId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    OccurredAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditEntries", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Tenants_OwnerTenantId_Code",
                schema: "mdm",
                table: "Tenants",
                columns: new[] { "OwnerTenantId", "Code" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditEntries_OwnerTenantId_OrganizationId_OccurredAt",
                schema: "mdm",
                table: "AuditEntries",
                columns: new[] { "OwnerTenantId", "OrganizationId", "OccurredAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AuditEntries",
                schema: "mdm");

            migrationBuilder.DropIndex(
                name: "IX_Tenants_OwnerTenantId_Code",
                schema: "mdm",
                table: "Tenants");

            migrationBuilder.DropColumn(
                name: "OwnerTenantId",
                schema: "mdm",
                table: "Tenants");
        }
    }
}

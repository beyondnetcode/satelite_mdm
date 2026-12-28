using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class ProyeccionDelTenantDeSsm : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "OwnerTenantId",
                schema: "mdm",
                table: "Tenants",
                newName: "TenantId");

            migrationBuilder.RenameIndex(
                name: "IX_Tenants_OwnerTenantId_Code",
                schema: "mdm",
                table: "Tenants",
                newName: "IX_Tenants_TenantId_Code");

            migrationBuilder.RenameColumn(
                name: "OwnerTenantId",
                schema: "mdm",
                table: "AuditEntries",
                newName: "TenantId");

            migrationBuilder.RenameIndex(
                name: "IX_AuditEntries_OwnerTenantId_OrganizationId_OccurredAt",
                schema: "mdm",
                table: "AuditEntries",
                newName: "IX_AuditEntries_TenantId_OrganizationId_OccurredAt");

            migrationBuilder.CreateTable(
                name: "tenant",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SsmTenantParentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Type = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    IsEntitled = table.Column<bool>(type: "bit", nullable: false),
                    SourceSequence = table.Column<long>(type: "bigint", nullable: false),
                    SyncedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_tenant", x => x.Id);
                    table.UniqueConstraint("AK_tenant_SsmTenantParentId", x => x.SsmTenantParentId);
                });

            migrationBuilder.CreateTable(
                name: "tenant_inbox",
                schema: "mdm",
                columns: table => new
                {
                    EventId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProcessedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_tenant_inbox", x => x.EventId);
                });

            migrationBuilder.CreateIndex(
                name: "IX_tenant_Code",
                schema: "mdm",
                table: "tenant",
                column: "Code",
                unique: true);

            // Las organizaciones que ya existen apuntan a tenants que la proyección aún no tiene: se deja una fila
            // provisional por tenant (secuencia 0, estado PENDING) para que la clave foránea se pueda crear. No opera:
            // el guardia responde 403 hasta que llegue el primer estado de SSM, que la reemplaza (D-033).
            migrationBuilder.Sql(
                """
                INSERT INTO mdm.tenant (Id, SsmTenantParentId, Code, Name, Type, Status, IsEntitled, SourceSequence, SyncedAt)
                SELECT NEWID(), t.TenantId,
                       CONCAT(N'PENDIENTE-', LEFT(REPLACE(CONVERT(nvarchar(36), t.TenantId), N'-', N''), 20)),
                       N'Pendiente de sincronizar con SSM', N'EXTERNAL', N'PENDING', 0, 0, SYSDATETIMEOFFSET()
                FROM (SELECT DISTINCT TenantId FROM mdm.Tenants) AS t;
                """);

            migrationBuilder.AddForeignKey(
                name: "FK_Tenants_tenant_TenantId",
                schema: "mdm",
                table: "Tenants",
                column: "TenantId",
                principalSchema: "mdm",
                principalTable: "tenant",
                principalColumn: "SsmTenantParentId",
                onDelete: ReferentialAction.NoAction);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Tenants_tenant_TenantId",
                schema: "mdm",
                table: "Tenants");

            migrationBuilder.DropTable(
                name: "tenant",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "tenant_inbox",
                schema: "mdm");

            migrationBuilder.RenameColumn(
                name: "TenantId",
                schema: "mdm",
                table: "Tenants",
                newName: "OwnerTenantId");

            migrationBuilder.RenameIndex(
                name: "IX_Tenants_TenantId_Code",
                schema: "mdm",
                table: "Tenants",
                newName: "IX_Tenants_OwnerTenantId_Code");

            migrationBuilder.RenameColumn(
                name: "TenantId",
                schema: "mdm",
                table: "AuditEntries",
                newName: "OwnerTenantId");

            migrationBuilder.RenameIndex(
                name: "IX_AuditEntries_TenantId_OrganizationId_OccurredAt",
                schema: "mdm",
                table: "AuditEntries",
                newName: "IX_AuditEntries_OwnerTenantId_OrganizationId_OccurredAt");
        }
    }
}

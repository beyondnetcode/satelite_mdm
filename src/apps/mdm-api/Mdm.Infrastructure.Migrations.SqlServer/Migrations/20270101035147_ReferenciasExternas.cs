using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>Los códigos con que otros sistemas conocen un socio, una sede, un rol o un servicio (G-741, D-118).</summary>
    public partial class ReferenciasExternas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddUniqueConstraint(
                name: "AK_PartyRoles_TenantId_PartyId_Id",
                schema: "mdm",
                table: "PartyRoles",
                columns: new[] { "TenantId", "PartyId", "Id" });

            migrationBuilder.CreateTable(
                name: "ExternalReferences",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ExternalSystemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SystemInstance = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: true, collation: "Latin1_General_100_BIN2"),
                    ExternalObjectType = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    ExternalKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_BIN2"),
                    ObjectKind = table.Column<byte>(type: "tinyint", nullable: false),
                    PartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    EstablishmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PartyRoleId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ServiceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    LastSyncedVersion = table.Column<long>(type: "bigint", nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ExternalReferences", x => x.Id);
                    table.CheckConstraint("CK_ExternalReferences_Object", "([ObjectKind] = 2 AND [PartyId] IS NOT NULL AND [EstablishmentId] IS NULL AND [PartyRoleId] IS NULL AND [ServiceId] IS NULL)\nOR ([ObjectKind] = 1 AND [PartyId] IS NOT NULL AND [EstablishmentId] IS NOT NULL AND [PartyRoleId] IS NULL AND [ServiceId] IS NULL)\nOR ([ObjectKind] = 4 AND [PartyId] IS NOT NULL AND [EstablishmentId] IS NULL AND [PartyRoleId] IS NOT NULL AND [ServiceId] IS NULL)\nOR ([ObjectKind] = 8 AND [PartyId] IS NULL AND [EstablishmentId] IS NULL AND [PartyRoleId] IS NULL AND [ServiceId] IS NOT NULL)");
                    table.CheckConstraint("CK_ExternalReferences_StatusId", "[StatusId] IN (1, 2, 3, 4)");
                    table.CheckConstraint("CK_ExternalReferences_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_ExternalReferences_EstablishmentId",
                        columns: x => new { x.TenantId, x.PartyId, x.EstablishmentId },
                        principalSchema: "mdm",
                        principalTable: "Establishments",
                        principalColumns: new[] { "TenantId", "PartyId", "Id" });
                    table.ForeignKey(
                        name: "FK_ExternalReferences_ExternalObjectType",
                        columns: x => new { x.TenantId, x.ExternalSystemId, x.ExternalObjectType },
                        principalSchema: "mdm",
                        principalTable: "ExternalSystemObjectTypes",
                        principalColumns: new[] { "TenantId", "ExternalSystemId", "Code" });
                    table.ForeignKey(
                        name: "FK_ExternalReferences_ExternalSystemId",
                        columns: x => new { x.TenantId, x.ExternalSystemId },
                        principalSchema: "mdm",
                        principalTable: "ExternalSystems",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_ExternalReferences_PartyId",
                        columns: x => new { x.TenantId, x.PartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_ExternalReferences_PartyRoleId",
                        columns: x => new { x.TenantId, x.PartyId, x.PartyRoleId },
                        principalSchema: "mdm",
                        principalTable: "PartyRoles",
                        principalColumns: new[] { "TenantId", "PartyId", "Id" });
                    table.ForeignKey(
                        name: "FK_ExternalReferences_ServiceId",
                        columns: x => new { x.TenantId, x.ServiceId },
                        principalSchema: "mdm",
                        principalTable: "Services",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_ExternalReferences_SystemInstance",
                        columns: x => new { x.TenantId, x.ExternalSystemId, x.SystemInstance },
                        principalSchema: "mdm",
                        principalTable: "ExternalSystemInstances",
                        principalColumns: new[] { "TenantId", "ExternalSystemId", "Code" });
                });

            migrationBuilder.CreateIndex(
                name: "IX_ExternalReferences_TenantId_PartyId_EstablishmentId",
                schema: "mdm",
                table: "ExternalReferences",
                columns: new[] { "TenantId", "PartyId", "EstablishmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_ExternalReferences_TenantId_PartyId_PartyRoleId",
                schema: "mdm",
                table: "ExternalReferences",
                columns: new[] { "TenantId", "PartyId", "PartyRoleId" });

            migrationBuilder.CreateIndex(
                name: "IX_ExternalReferences_TenantId_ServiceId",
                schema: "mdm",
                table: "ExternalReferences",
                columns: new[] { "TenantId", "ServiceId" });

            migrationBuilder.CreateIndex(
                name: "IX_ExternalReferences_TenantId_System_Instance",
                schema: "mdm",
                table: "ExternalReferences",
                columns: new[] { "TenantId", "ExternalSystemId", "SystemInstance" });

            migrationBuilder.CreateIndex(
                name: "UX_ExternalReferences_TenantId_Key",
                schema: "mdm",
                table: "ExternalReferences",
                columns: new[] { "TenantId", "ExternalSystemId", "ExternalObjectType", "ExternalKey", "SystemInstance" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Retirar la tabla perdería los códigos de los tenants: se detiene. En EXEC, porque un script idempotente analiza también las
            // migraciones que no aplica.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[ExternalReferences])
                BEGIN;
                    THROW 51000, ''Hay referencias externas: expórtalas y vacía la tabla antes de revertir.'', 1;
                END;')
                """);

            migrationBuilder.DropTable(
                name: "ExternalReferences",
                schema: "mdm");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_PartyRoles_TenantId_PartyId_Id",
                schema: "mdm",
                table: "PartyRoles");
        }
    }
}

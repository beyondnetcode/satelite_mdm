using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>Con qué empresas del grupo y unidades de negocio se usa cada uso de un servicio (G-741, D-120).</summary>
    public partial class AsociacionesDeServicios : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ServiceUsageAssignments",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ServiceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    KindId = table.Column<byte>(type: "tinyint", nullable: false),
                    PartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BusinessUnitCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
                    EndedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    EndedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    EndReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServiceUsageAssignments", x => x.Id);
                    table.CheckConstraint("CK_ServiceUsageAssignments_Closure", "([StatusId] = 1 AND [EndedAt] IS NULL AND [EndedBy] IS NULL AND [EndReason] IS NULL) OR ([StatusId] = 2 AND [EndedAt] IS NOT NULL AND [EndedBy] IS NOT NULL AND [ValidTo] IS NOT NULL)");
                    table.CheckConstraint("CK_ServiceUsageAssignments_StatusId", "[StatusId] IN (1, 2)");
                    table.CheckConstraint("CK_ServiceUsageAssignments_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom] OR ([StatusId] = 2 AND [ValidTo] = DATEADD(day, -1, [ValidFrom]))");
                    table.ForeignKey(
                        name: "FK_ServiceUsageAssignments_BusinessUnitCode",
                        column: x => x.BusinessUnitCode,
                        principalSchema: "mdm",
                        principalTable: "BusinessUnits",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_ServiceUsageAssignments_PartyId",
                        columns: x => new { x.TenantId, x.PartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_ServiceUsageAssignments_Usage",
                        columns: x => new { x.TenantId, x.ServiceId, x.KindId },
                        principalSchema: "mdm",
                        principalTable: "ServiceUsages",
                        principalColumns: new[] { "TenantId", "ServiceId", "KindId" });
                });

            migrationBuilder.CreateIndex(
                name: "IX_ServiceUsageAssignments_BusinessUnitCode",
                schema: "mdm",
                table: "ServiceUsageAssignments",
                column: "BusinessUnitCode");

            migrationBuilder.CreateIndex(
                name: "IX_ServiceUsageAssignments_TenantId_BusinessUnitCode",
                schema: "mdm",
                table: "ServiceUsageAssignments",
                columns: new[] { "TenantId", "BusinessUnitCode" });

            migrationBuilder.CreateIndex(
                name: "IX_ServiceUsageAssignments_TenantId_PartyId",
                schema: "mdm",
                table: "ServiceUsageAssignments",
                columns: new[] { "TenantId", "PartyId" });

            migrationBuilder.CreateIndex(
                name: "IX_ServiceUsageAssignments_TenantId_ServiceId_KindId",
                schema: "mdm",
                table: "ServiceUsageAssignments",
                columns: new[] { "TenantId", "ServiceId", "KindId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Retirar la tabla perdería lo que aprobaron los tenants: se detiene. En EXEC, porque un script idempotente analiza también las
            // migraciones que no aplica.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[ServiceUsageAssignments])
                BEGIN;
                    THROW 51000, ''Hay servicios asociados a empresas: expórtalos y vacía la tabla antes de revertir.'', 1;
                END;')
                """);

            migrationBuilder.DropTable(
                name: "ServiceUsageAssignments",
                schema: "mdm");
        }
    }
}

using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class EmpresaDelTenant : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "TenantCompanies",
                schema: "mdm",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TenantCompanies", x => x.TenantId);
                    table.CheckConstraint("CK_TenantCompanies_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_TenantCompanies_PartyId",
                        columns: x => new { x.TenantId, x.PartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_TenantCompanies_tenant_TenantId",
                        column: x => x.TenantId,
                        principalSchema: "mdm",
                        principalTable: "tenant",
                        principalColumn: "SsmTenantParentId");
                });

            migrationBuilder.CreateIndex(
                name: "UX_TenantCompanies_PartyId",
                schema: "mdm",
                table: "TenantCompanies",
                column: "PartyId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_TenantCompanies_TenantId_PartyId",
                schema: "mdm",
                table: "TenantCompanies",
                columns: new[] { "TenantId", "PartyId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "TenantCompanies",
                schema: "mdm");
        }
    }
}

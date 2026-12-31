using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>El catálogo de sistemas externos de cada tenant (G-751, D-106). Nace vacío: los códigos ERP ya guardados no se tocan.</summary>
    public partial class SistemasExternos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ExternalSystems",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    OriginId = table.Column<byte>(type: "tinyint", nullable: false),
                    AcceptsReferences = table.Column<bool>(type: "bit", nullable: false),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ExternalSystems", x => x.Id);
                    table.UniqueConstraint("AK_ExternalSystems_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_ExternalSystems_OriginId", "[OriginId] IN (1, 2, 3)");
                    table.CheckConstraint("CK_ExternalSystems_StatusId", "[StatusId] IN (1, 2)");
                    table.CheckConstraint("CK_ExternalSystems_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_ExternalSystems_tenant_TenantId",
                        column: x => x.TenantId,
                        principalSchema: "mdm",
                        principalTable: "tenant",
                        principalColumn: "SsmTenantParentId");
                });

            migrationBuilder.CreateTable(
                name: "ExternalSystemInstances",
                schema: "mdm",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ExternalSystemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    IsActive = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ExternalSystemInstances", x => new { x.TenantId, x.ExternalSystemId, x.Code });
                    table.ForeignKey(
                        name: "FK_ExternalSystemInstances_ExternalSystemId",
                        columns: x => new { x.TenantId, x.ExternalSystemId },
                        principalSchema: "mdm",
                        principalTable: "ExternalSystems",
                        principalColumns: new[] { "TenantId", "Id" });
                });

            migrationBuilder.CreateTable(
                name: "ExternalSystemObjectTypes",
                schema: "mdm",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ExternalSystemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    AppliesTo = table.Column<byte>(type: "tinyint", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    IsActive = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ExternalSystemObjectTypes", x => new { x.TenantId, x.ExternalSystemId, x.Code });
                    table.CheckConstraint("CK_ExternalSystemObjectTypes_AppliesTo", "[AppliesTo] BETWEEN 1 AND 15");
                    table.ForeignKey(
                        name: "FK_ExternalSystemObjectTypes_ExternalSystemId",
                        columns: x => new { x.TenantId, x.ExternalSystemId },
                        principalSchema: "mdm",
                        principalTable: "ExternalSystems",
                        principalColumns: new[] { "TenantId", "Id" });
                });

            migrationBuilder.CreateIndex(
                name: "UX_ExternalSystems_TenantId_Code",
                schema: "mdm",
                table: "ExternalSystems",
                columns: new[] { "TenantId", "Code" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ExternalSystemInstances",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "ExternalSystemObjectTypes",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "ExternalSystems",
                schema: "mdm");
        }
    }
}

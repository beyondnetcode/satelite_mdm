using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>Los lugares de llenado de las sedes con sus zonas, y el catálogo de sus tipos con los valores del prototipo (G-741, G-753, D-118).</summary>
    public partial class LugaresDeLlenado : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddUniqueConstraint(
                name: "AK_Establishments_TenantId_PartyId_Id",
                schema: "mdm",
                table: "Establishments",
                columns: new[] { "TenantId", "PartyId", "Id" });

            migrationBuilder.CreateTable(
                name: "FillingSiteKinds",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FillingSiteKinds", x => x.Code);
                    table.CheckConstraint("CK_FillingSiteKinds_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "FillingSites",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EstablishmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    KindCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    Latitude = table.Column<decimal>(type: "decimal(9,6)", precision: 9, scale: 6, nullable: true),
                    Longitude = table.Column<decimal>(type: "decimal(9,6)", precision: 9, scale: 6, nullable: true),
                    GeofenceRadiusMeters = table.Column<int>(type: "int", nullable: true),
                    LocationId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AccessReference = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    MaxSimultaneousContainers = table.Column<byte>(type: "tinyint", nullable: true),
                    AcceptsReefer = table.Column<bool>(type: "bit", nullable: false),
                    AcceptsDangerousGoods = table.Column<bool>(type: "bit", nullable: false),
                    ScheduleNotes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Observations = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    ClosedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    ClosedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FillingSites", x => x.Id);
                    table.UniqueConstraint("AK_FillingSites_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_FillingSites_Capacity", "[MaxSimultaneousContainers] IS NULL OR [MaxSimultaneousContainers] BETWEEN 1 AND 99");
                    table.CheckConstraint("CK_FillingSites_Closure", "([StatusId] <> 3 AND [ClosedAt] IS NULL AND [ClosedBy] IS NULL) OR ([StatusId] = 3 AND [ClosedAt] IS NOT NULL AND [ClosedBy] IS NOT NULL)");
                    table.CheckConstraint("CK_FillingSites_Point", "([Latitude] IS NULL AND [Longitude] IS NULL AND [GeofenceRadiusMeters] IS NULL) OR ([Latitude] IS NOT NULL AND [Longitude] IS NOT NULL AND [Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180 AND ([GeofenceRadiusMeters] IS NULL OR [GeofenceRadiusMeters] BETWEEN 10 AND 5000))");
                    table.CheckConstraint("CK_FillingSites_StatusId", "[StatusId] IN (1, 2, 3)");
                    table.CheckConstraint("CK_FillingSites_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.ForeignKey(
                        name: "FK_FillingSites_EstablishmentId",
                        columns: x => new { x.TenantId, x.PartyId, x.EstablishmentId },
                        principalSchema: "mdm",
                        principalTable: "Establishments",
                        principalColumns: new[] { "TenantId", "PartyId", "Id" });
                    table.ForeignKey(
                        name: "FK_FillingSites_KindCode",
                        column: x => x.KindCode,
                        principalSchema: "mdm",
                        principalTable: "FillingSiteKinds",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_FillingSites_LocationId",
                        columns: x => new { x.TenantId, x.LocationId },
                        principalSchema: "mdm",
                        principalTable: "Locations",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_FillingSites_PartyId",
                        columns: x => new { x.TenantId, x.PartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                });

            migrationBuilder.CreateTable(
                name: "FillingZones",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FillingSiteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    MaxSimultaneousContainers = table.Column<byte>(type: "tinyint", nullable: true),
                    Observations = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FillingZones", x => x.Id);
                    table.CheckConstraint("CK_FillingZones_Capacity", "[MaxSimultaneousContainers] IS NULL OR [MaxSimultaneousContainers] BETWEEN 1 AND 99");
                    table.CheckConstraint("CK_FillingZones_StatusId", "[StatusId] IN (1, 2)");
                    table.ForeignKey(
                        name: "FK_FillingZones_FillingSiteId",
                        columns: x => new { x.TenantId, x.FillingSiteId },
                        principalSchema: "mdm",
                        principalTable: "FillingSites",
                        principalColumns: new[] { "TenantId", "Id" });
                });

            migrationBuilder.CreateIndex(
                name: "IX_FillingSites_KindCode",
                schema: "mdm",
                table: "FillingSites",
                column: "KindCode");

            migrationBuilder.CreateIndex(
                name: "IX_FillingSites_TenantId_Code",
                schema: "mdm",
                table: "FillingSites",
                columns: new[] { "TenantId", "Code", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_FillingSites_TenantId_EstablishmentId",
                schema: "mdm",
                table: "FillingSites",
                columns: new[] { "TenantId", "PartyId", "EstablishmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_FillingSites_TenantId_LocationId",
                schema: "mdm",
                table: "FillingSites",
                columns: new[] { "TenantId", "LocationId" });

            migrationBuilder.CreateIndex(
                name: "IX_FillingSites_TenantId_PartyId",
                schema: "mdm",
                table: "FillingSites",
                columns: new[] { "TenantId", "PartyId" });

            migrationBuilder.CreateIndex(
                name: "UX_FillingSites_PartyId_Code",
                schema: "mdm",
                table: "FillingSites",
                columns: new[] { "PartyId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FillingZones_TenantId_FillingSiteId",
                schema: "mdm",
                table: "FillingZones",
                columns: new[] { "TenantId", "FillingSiteId" });

            migrationBuilder.CreateIndex(
                name: "UX_FillingZones_FillingSiteId_Code",
                schema: "mdm",
                table: "FillingZones",
                columns: new[] { "FillingSiteId", "Code" },
                unique: true);

            FillingSiteSeed.Insert(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Retirar las tablas perdería los lugares de los tenants y lo que se haya corregido del catálogo: se detiene. En EXEC, porque un script
            // idempotente analiza también las migraciones que no aplica.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[FillingSites])
                    OR EXISTS (SELECT 1 FROM [mdm].[FillingSiteKinds] WHERE [Version] > 1 OR [CreatedBy] <> ''carga-inicial'')
                BEGIN;
                    THROW 51000, ''Hay lugares de llenado o tipos corregidos: expórtalos y vacía las tablas antes de revertir.'', 1;
                END;')
                """);

            migrationBuilder.DropTable(
                name: "FillingZones",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "FillingSites",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "FillingSiteKinds",
                schema: "mdm");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_Establishments_TenantId_PartyId_Id",
                schema: "mdm",
                table: "Establishments");
        }
    }
}

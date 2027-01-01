using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>Las unidades de negocio con sus asignaciones, y las relaciones entre socios con sus tipos; los dos catálogos, con los valores del prototipo (G-741, D-114).</summary>
    public partial class UnidadesDeNegocioYRelaciones : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BusinessUnits",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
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
                    table.PrimaryKey("PK_BusinessUnits", x => x.Code);
                    table.CheckConstraint("CK_BusinessUnits_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "RelationshipKinds",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FromLabel = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ToLabel = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    FromRoleRequired = table.Column<bool>(type: "bit", nullable: false),
                    ToRoleRequired = table.Column<bool>(type: "bit", nullable: false),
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
                    table.PrimaryKey("PK_RelationshipKinds", x => x.Code);
                    table.CheckConstraint("CK_RelationshipKinds_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "PartyBusinessUnits",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BusinessUnitCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    PartyRoleId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    Observations = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    EndedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    EndedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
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
                    table.PrimaryKey("PK_PartyBusinessUnits", x => x.Id);
                    table.UniqueConstraint("AK_PartyBusinessUnits_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_PartyBusinessUnits_Closure", "([StatusId] = 1 AND [EndedAt] IS NULL AND [EndedBy] IS NULL) OR ([StatusId] = 2 AND [EndedAt] IS NOT NULL AND [EndedBy] IS NOT NULL AND [ValidTo] IS NOT NULL)");
                    table.CheckConstraint("CK_PartyBusinessUnits_StatusId", "[StatusId] IN (1, 2)");
                    table.CheckConstraint("CK_PartyBusinessUnits_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom] OR ([StatusId] = 2 AND [ValidTo] = DATEADD(day, -1, [ValidFrom]))");
                    table.ForeignKey(
                        name: "FK_PartyBusinessUnits_BusinessUnitCode",
                        column: x => x.BusinessUnitCode,
                        principalSchema: "mdm",
                        principalTable: "BusinessUnits",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_PartyBusinessUnits_PartyId",
                        columns: x => new { x.TenantId, x.PartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_PartyBusinessUnits_PartyRoleId",
                        column: x => x.PartyRoleId,
                        principalSchema: "mdm",
                        principalTable: "PartyRoles",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "PartyRelationships",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FromPartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ToPartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    KindCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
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
                    table.PrimaryKey("PK_PartyRelationships", x => x.Id);
                    table.CheckConstraint("CK_PartyRelationships_Ended", "[StatusId] = 1 OR [ValidTo] IS NOT NULL");
                    table.CheckConstraint("CK_PartyRelationships_Ends", "[FromPartyId] <> [ToPartyId]");
                    table.CheckConstraint("CK_PartyRelationships_StatusId", "[StatusId] IN (1, 2)");
                    table.CheckConstraint("CK_PartyRelationships_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.CheckConstraint("CK_PartyRelationships_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_PartyRelationships_FromPartyId",
                        columns: x => new { x.TenantId, x.FromPartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_PartyRelationships_KindCode",
                        column: x => x.KindCode,
                        principalSchema: "mdm",
                        principalTable: "RelationshipKinds",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_PartyRelationships_ToPartyId",
                        columns: x => new { x.TenantId, x.ToPartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                });

            migrationBuilder.CreateTable(
                name: "RelationshipKindRoleTypes",
                schema: "mdm",
                columns: table => new
                {
                    KindCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    EndId = table.Column<byte>(type: "tinyint", nullable: false),
                    RoleTypeCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RelationshipKindRoleTypes", x => new { x.KindCode, x.EndId, x.RoleTypeCode });
                    table.CheckConstraint("CK_RelationshipKindRoleTypes_EndId", "[EndId] IN (1, 2)");
                    table.ForeignKey(
                        name: "FK_RelationshipKindRoleTypes_KindCode",
                        column: x => x.KindCode,
                        principalSchema: "mdm",
                        principalTable: "RelationshipKinds",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_RelationshipKindRoleTypes_RoleTypeCode",
                        column: x => x.RoleTypeCode,
                        principalSchema: "mdm",
                        principalTable: "PartyRoleTypes",
                        principalColumn: "Code");
                });

            migrationBuilder.CreateTable(
                name: "PartyBusinessUnitSystems",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AssignmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ExternalSystemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    InstanceCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: true, collation: "Latin1_General_100_BIN2"),
                    AddedOn = table.Column<DateOnly>(type: "date", nullable: false),
                    RemovedOn = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PartyBusinessUnitSystems", x => x.Id);
                    table.CheckConstraint("CK_PartyBusinessUnitSystems_Dates", "[RemovedOn] IS NULL OR [RemovedOn] >= [AddedOn]");
                    table.ForeignKey(
                        name: "FK_PartyBusinessUnitSystems_AssignmentId",
                        columns: x => new { x.TenantId, x.AssignmentId },
                        principalSchema: "mdm",
                        principalTable: "PartyBusinessUnits",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_PartyBusinessUnitSystems_ExternalSystemId",
                        columns: x => new { x.TenantId, x.ExternalSystemId },
                        principalSchema: "mdm",
                        principalTable: "ExternalSystems",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_PartyBusinessUnitSystems_InstanceCode",
                        columns: x => new { x.TenantId, x.ExternalSystemId, x.InstanceCode },
                        principalSchema: "mdm",
                        principalTable: "ExternalSystemInstances",
                        principalColumns: new[] { "TenantId", "ExternalSystemId", "Code" });
                });

            migrationBuilder.CreateIndex(
                name: "IX_PartyBusinessUnits_BusinessUnitCode",
                schema: "mdm",
                table: "PartyBusinessUnits",
                column: "BusinessUnitCode");

            migrationBuilder.CreateIndex(
                name: "IX_PartyBusinessUnits_PartyRoleId",
                schema: "mdm",
                table: "PartyBusinessUnits",
                column: "PartyRoleId");

            migrationBuilder.CreateIndex(
                name: "IX_PartyBusinessUnits_TenantId_BusinessUnitCode",
                schema: "mdm",
                table: "PartyBusinessUnits",
                columns: new[] { "TenantId", "BusinessUnitCode" });

            migrationBuilder.CreateIndex(
                name: "IX_PartyBusinessUnits_TenantId_PartyId",
                schema: "mdm",
                table: "PartyBusinessUnits",
                columns: new[] { "TenantId", "PartyId" });

            migrationBuilder.CreateIndex(
                name: "UX_PartyBusinessUnits_PartyId_Unit_ValidFrom",
                schema: "mdm",
                table: "PartyBusinessUnits",
                columns: new[] { "PartyId", "BusinessUnitCode", "ValidFrom" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PartyBusinessUnitSystems_System",
                schema: "mdm",
                table: "PartyBusinessUnitSystems",
                columns: new[] { "TenantId", "ExternalSystemId", "InstanceCode" });

            migrationBuilder.CreateIndex(
                name: "IX_PartyBusinessUnitSystems_TenantId_AssignmentId",
                schema: "mdm",
                table: "PartyBusinessUnitSystems",
                columns: new[] { "TenantId", "AssignmentId" });

            migrationBuilder.CreateIndex(
                name: "UX_PartyBusinessUnitSystems_InUse",
                schema: "mdm",
                table: "PartyBusinessUnitSystems",
                columns: new[] { "AssignmentId", "ExternalSystemId" },
                unique: true,
                filter: "[RemovedOn] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_PartyRelationships_KindCode",
                schema: "mdm",
                table: "PartyRelationships",
                column: "KindCode");

            migrationBuilder.CreateIndex(
                name: "IX_PartyRelationships_TenantId_FromPartyId_KindCode",
                schema: "mdm",
                table: "PartyRelationships",
                columns: new[] { "TenantId", "FromPartyId", "KindCode" });

            migrationBuilder.CreateIndex(
                name: "IX_PartyRelationships_TenantId_ToPartyId_KindCode",
                schema: "mdm",
                table: "PartyRelationships",
                columns: new[] { "TenantId", "ToPartyId", "KindCode" });

            migrationBuilder.CreateIndex(
                name: "IX_RelationshipKindRoleTypes_RoleTypeCode",
                schema: "mdm",
                table: "RelationshipKindRoleTypes",
                column: "RoleTypeCode");

            BusinessUnitAndRelationshipSeed.Insert(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // No borra lo que alguien guardó: asignaciones, relaciones, ni unidades o reglas añadidas o cambiadas después de la carga inicial.
            // Con EXEC, la comprobación se compila al ejecutarse y el script idempotente vale también sobre una base que ya no tiene las tablas.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[PartyBusinessUnits])
                    OR EXISTS (SELECT 1 FROM [mdm].[PartyRelationships])
                    OR EXISTS (SELECT 1 FROM [mdm].[BusinessUnits] WHERE [Version] > 1 OR [CreatedBy] <> ''carga-inicial'')
                    OR EXISTS (SELECT 1 FROM [mdm].[RelationshipKinds] WHERE [Version] > 1)
                BEGIN;
                    THROW 51000, ''Hay unidades de negocio o relaciones guardadas: consérvalas aparte o bórralas antes de revertir UnidadesDeNegocioYRelaciones.'', 1;
                END;');
                """);

            migrationBuilder.DropTable(
                name: "PartyBusinessUnitSystems",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "PartyRelationships",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "RelationshipKindRoleTypes",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "PartyBusinessUnits",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "RelationshipKinds",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "BusinessUnits",
                schema: "mdm");
        }
    }
}

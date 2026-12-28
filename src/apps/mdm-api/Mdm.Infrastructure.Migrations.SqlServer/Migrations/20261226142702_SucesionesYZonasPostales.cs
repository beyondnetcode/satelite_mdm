using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class SucesionesYZonasPostales : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "GeoPlaceSuccessors",
                schema: "mdm_geo",
                columns: table => new
                {
                    GeoPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SuccessorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GeoPlaceSuccessors", x => new { x.GeoPlaceId, x.SuccessorId });
                    table.CheckConstraint("CK_GeoPlaceSuccessors_Other", "[SuccessorId] <> [GeoPlaceId]");
                    table.ForeignKey(
                        name: "FK_GeoPlaceSuccessors_GeoPlaceId",
                        column: x => x.GeoPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_GeoPlaceSuccessors_SuccessorId",
                        column: x => x.SuccessorId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "PostalZones",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CountryPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(20)", unicode: false, maxLength: 20, nullable: false, collation: "Latin1_General_100_BIN2"),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
                    SourceLicenseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SourceVersion = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PostalZones", x => x.Id);
                    table.CheckConstraint("CK_PostalZones_Validity", "[ValidTo] IS NULL OR [ValidFrom] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.CheckConstraint("CK_PostalZones_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_PostalZones_CountryPlaceId",
                        column: x => x.CountryPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_PostalZones_SourceLicenseId",
                        column: x => x.SourceLicenseId,
                        principalSchema: "mdm_geo",
                        principalTable: "SourceLicenses",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "Successions",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TypeId = table.Column<byte>(type: "tinyint", nullable: false),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    LegalAct = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    EffectiveOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Note = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ProposedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    ProposedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_BIN2"),
                    DecidedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    DecidedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true, collation: "Latin1_General_100_BIN2"),
                    DecisionReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Successions", x => x.Id);
                    table.CheckConstraint("CK_Successions_DecidedBy", "[DecidedBy] IS NULL OR [DecidedBy] <> [ProposedBy]");
                    table.CheckConstraint("CK_Successions_Decision", "([StatusId] = 1 AND [DecidedAt] IS NULL AND [DecidedBy] IS NULL) OR ([StatusId] <> 1 AND [DecidedAt] IS NOT NULL AND [DecidedBy] IS NOT NULL)");
                    table.CheckConstraint("CK_Successions_StatusId", "[StatusId] IN (1, 2, 3, 4)");
                    table.CheckConstraint("CK_Successions_TypeId", "[TypeId] IN (1, 2, 3, 4, 5, 6)");
                    table.CheckConstraint("CK_Successions_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "PostalZonePlaces",
                schema: "mdm_geo",
                columns: table => new
                {
                    PostalZoneId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    GeoPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PostalZonePlaces", x => new { x.PostalZoneId, x.GeoPlaceId });
                    table.ForeignKey(
                        name: "FK_PostalZonePlaces_GeoPlaceId",
                        column: x => x.GeoPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_PostalZonePlaces_PostalZoneId",
                        column: x => x.PostalZoneId,
                        principalSchema: "mdm_geo",
                        principalTable: "PostalZones",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "SuccessionAddressReviews",
                schema: "mdm",
                columns: table => new
                {
                    SuccessionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerTypeId = table.Column<byte>(type: "tinyint", nullable: false),
                    DecisionId = table.Column<byte>(type: "tinyint", nullable: false),
                    TargetPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ResolvedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    ResolvedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SuccessionAddressReviews", x => new { x.SuccessionId, x.OwnerId });
                    table.CheckConstraint("CK_SuccessionAddressReviews_Decision", "([DecisionId] = 1 AND [TargetPlaceId] IS NOT NULL) OR ([DecisionId] = 2 AND [TargetPlaceId] IS NULL)");
                    table.CheckConstraint("CK_SuccessionAddressReviews_OwnerTypeId", "[OwnerTypeId] IN (1, 2)");
                    table.ForeignKey(
                        name: "FK_SuccessionAddressReviews_SuccessionId",
                        column: x => x.SuccessionId,
                        principalSchema: "mdm_geo",
                        principalTable: "Successions",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SuccessionAddressReviews_TargetPlaceId",
                        column: x => x.TargetPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SuccessionAddressReviews_tenant_TenantId",
                        column: x => x.TenantId,
                        principalSchema: "mdm",
                        principalTable: "tenant",
                        principalColumn: "SsmTenantParentId");
                });

            migrationBuilder.CreateTable(
                name: "SuccessionParticipants",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SuccessionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Position = table.Column<byte>(type: "tinyint", nullable: false),
                    GeoPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RoleId = table.Column<byte>(type: "tinyint", nullable: false),
                    ContinuesAfter = table.Column<bool>(type: "bit", nullable: true),
                    NewParentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    NewSchemeCode = table.Column<string>(type: "varchar(30)", unicode: false, maxLength: 30, nullable: true, collation: "Latin1_General_100_BIN2"),
                    NewCodeValue = table.Column<string>(type: "varchar(35)", unicode: false, maxLength: 35, nullable: true, collation: "Latin1_General_100_BIN2"),
                    NewOfficialName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true, collation: "Latin1_General_100_CI_AS"),
                    AppliedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    Attempts = table.Column<byte>(type: "tinyint", nullable: false),
                    FailedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    FailureReason = table.Column<string>(type: "varchar(100)", unicode: false, maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SuccessionParticipants", x => x.Id);
                    table.CheckConstraint("CK_SuccessionParticipants_Applied", "[AppliedAt] IS NULL OR [FailedAt] IS NULL");
                    table.CheckConstraint("CK_SuccessionParticipants_Continues", "([RoleId] = 1 AND [ContinuesAfter] IS NOT NULL) OR ([RoleId] <> 1 AND [ContinuesAfter] IS NULL)");
                    table.CheckConstraint("CK_SuccessionParticipants_NewCode", "([NewSchemeCode] IS NULL AND [NewCodeValue] IS NULL) OR ([NewSchemeCode] IS NOT NULL AND [NewCodeValue] IS NOT NULL)");
                    table.CheckConstraint("CK_SuccessionParticipants_RoleId", "[RoleId] IN (1, 2, 3)");
                    table.ForeignKey(
                        name: "FK_SuccessionParticipants_GeoPlaceId",
                        column: x => x.GeoPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SuccessionParticipants_NewParentId",
                        column: x => x.NewParentId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SuccessionParticipants_SuccessionId",
                        column: x => x.SuccessionId,
                        principalSchema: "mdm_geo",
                        principalTable: "Successions",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_GeoPlaceSuccessors_SuccessorId",
                schema: "mdm_geo",
                table: "GeoPlaceSuccessors",
                column: "SuccessorId");

            migrationBuilder.CreateIndex(
                name: "IX_PostalZonePlaces_GeoPlaceId",
                schema: "mdm_geo",
                table: "PostalZonePlaces",
                column: "GeoPlaceId");

            migrationBuilder.CreateIndex(
                name: "IX_PostalZones_Code",
                schema: "mdm_geo",
                table: "PostalZones",
                columns: new[] { "Code", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_PostalZones_SourceLicenseId",
                schema: "mdm_geo",
                table: "PostalZones",
                column: "SourceLicenseId");

            migrationBuilder.CreateIndex(
                name: "UX_PostalZones_Country_Code_Open",
                schema: "mdm_geo",
                table: "PostalZones",
                columns: new[] { "CountryPlaceId", "Code" },
                unique: true,
                filter: "[ValidTo] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_SuccessionAddressReviews_TargetPlaceId",
                schema: "mdm",
                table: "SuccessionAddressReviews",
                column: "TargetPlaceId");

            migrationBuilder.CreateIndex(
                name: "IX_SuccessionAddressReviews_TenantId",
                schema: "mdm",
                table: "SuccessionAddressReviews",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_SuccessionParticipants_GeoPlaceId",
                schema: "mdm_geo",
                table: "SuccessionParticipants",
                column: "GeoPlaceId");

            migrationBuilder.CreateIndex(
                name: "IX_SuccessionParticipants_NewParentId",
                schema: "mdm_geo",
                table: "SuccessionParticipants",
                column: "NewParentId");

            migrationBuilder.CreateIndex(
                name: "UX_SuccessionParticipants_SuccessionId_GeoPlaceId",
                schema: "mdm_geo",
                table: "SuccessionParticipants",
                columns: new[] { "SuccessionId", "GeoPlaceId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Successions_EffectiveOn",
                schema: "mdm_geo",
                table: "Successions",
                columns: new[] { "EffectiveOn", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_Successions_StatusId_EffectiveOn",
                schema: "mdm_geo",
                table: "Successions",
                columns: new[] { "StatusId", "EffectiveOn", "Id" });

            GeographySeed.InsertOwnSource(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Un lugar que ya cambió por una sucesión no se puede devolver a como era: antes de perder por qué cambió, se detiene.
            migrationBuilder.Sql(
                """
                IF EXISTS (SELECT 1 FROM [mdm_geo].[SuccessionParticipants] WHERE [AppliedAt] IS NOT NULL)
                    OR EXISTS (SELECT 1 FROM [mdm_geo].[GeoPlaceNames] n JOIN [mdm_geo].[SourceLicenses] s ON s.[Id] = n.[SourceLicenseId] WHERE s.[Code] = 'ORG')
                    THROW 50000, 'Hay lugares cambiados por una sucesión o por una persona: el esquema anterior no puede explicarlos.', 1;
                """);

            migrationBuilder.DropTable(
                name: "GeoPlaceSuccessors",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "PostalZonePlaces",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "SuccessionAddressReviews",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "SuccessionParticipants",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "PostalZones",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "Successions",
                schema: "mdm_geo");

            migrationBuilder.Sql("DELETE FROM [mdm_geo].[SourceLicenses] WHERE [Code] = 'ORG';");
        }
    }
}

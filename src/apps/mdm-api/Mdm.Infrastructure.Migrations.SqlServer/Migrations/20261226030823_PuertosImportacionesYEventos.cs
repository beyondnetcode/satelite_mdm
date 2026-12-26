using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class PuertosImportacionesYEventos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "IataCode",
                schema: "mdm_geo",
                table: "GeoPlaces",
                type: "char(3)",
                unicode: false,
                fixedLength: true,
                maxLength: 3,
                nullable: true,
                collation: "Latin1_General_100_BIN2");

            migrationBuilder.AddColumn<decimal>(
                name: "Latitude",
                schema: "mdm_geo",
                table: "GeoPlaces",
                type: "decimal(9,6)",
                precision: 9,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Longitude",
                schema: "mdm_geo",
                table: "GeoPlaces",
                type: "decimal(9,6)",
                precision: 9,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<byte>(
                name: "PointPrecisionId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                type: "tinyint",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "PointSourceLicenseId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PointSourceVersion",
                schema: "mdm_geo",
                table: "GeoPlaces",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<byte>(
                name: "TradeOriginId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                type: "tinyint",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "UneceStatusDate",
                schema: "mdm_geo",
                table: "GeoPlaces",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<byte>(
                name: "UneceStatusId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                type: "tinyint",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ImportBatches",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SourceLicenseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SourceVersion = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    DataCutoffDate = table.Column<DateOnly>(type: "date", nullable: false),
                    FormatId = table.Column<byte>(type: "tinyint", nullable: false),
                    CountryCode = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: true, collation: "Latin1_General_100_BIN2"),
                    FileName = table.Column<string>(type: "nvarchar(260)", maxLength: 260, nullable: false),
                    FileSha256 = table.Column<byte[]>(type: "binary(32)", nullable: false),
                    FileSizeBytes = table.Column<long>(type: "bigint", nullable: false),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    AddedCount = table.Column<int>(type: "int", nullable: false),
                    ChangedCount = table.Column<int>(type: "int", nullable: false),
                    RemovedCount = table.Column<int>(type: "int", nullable: false),
                    SuccessionCount = table.Column<int>(type: "int", nullable: false),
                    ErrorCount = table.Column<int>(type: "int", nullable: false),
                    PendingDecisionCount = table.Column<int>(type: "int", nullable: false),
                    AppliedCount = table.Column<int>(type: "int", nullable: false),
                    FailedCount = table.Column<int>(type: "int", nullable: false),
                    UploadedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UploadedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_BIN2"),
                    DecidedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    DecidedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true, collation: "Latin1_General_100_BIN2"),
                    DecisionReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    FailureReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ImportBatches", x => x.Id);
                    table.CheckConstraint("CK_ImportBatches_DecidedBy", "[DecidedBy] IS NULL OR [DecidedBy] <> [UploadedBy]");
                    table.CheckConstraint("CK_ImportBatches_FormatId", "[FormatId] IN (1, 2, 3, 4, 5, 6)");
                    table.CheckConstraint("CK_ImportBatches_PendingDecisionCount", "[PendingDecisionCount] >= 0");
                    table.CheckConstraint("CK_ImportBatches_StatusId", "[StatusId] IN (1, 2, 3, 4, 5, 6, 7, 8, 9)");
                    table.CheckConstraint("CK_ImportBatches_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_ImportBatches_SourceLicenseId",
                        column: x => x.SourceLicenseId,
                        principalSchema: "mdm_geo",
                        principalTable: "SourceLicenses",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "OutboxMessages",
                schema: "mdm",
                columns: table => new
                {
                    Position = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    EventId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Stream = table.Column<string>(type: "varchar(20)", unicode: false, maxLength: 20, nullable: false),
                    Type = table.Column<string>(type: "varchar(100)", unicode: false, maxLength: 100, nullable: false),
                    Key = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Payload = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    OccurredAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    PublishedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    Attempts = table.Column<int>(type: "int", nullable: false),
                    LastError = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OutboxMessages", x => x.Position);
                });

            migrationBuilder.CreateTable(
                name: "TradeLocationFunctions",
                schema: "mdm_geo",
                columns: table => new
                {
                    GeoPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FunctionCode = table.Column<string>(type: "char(1)", unicode: false, fixedLength: true, maxLength: 1, nullable: false, collation: "Latin1_General_100_BIN2")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TradeLocationFunctions", x => new { x.GeoPlaceId, x.FunctionCode });
                    table.CheckConstraint("CK_TradeLocationFunctions_FunctionCode", "[FunctionCode] IN ('0', '1', '2', '3', '4', '5', '6', '7', '8', 'A', 'B')");
                    table.ForeignKey(
                        name: "FK_TradeLocationFunctions_GeoPlaceId",
                        column: x => x.GeoPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ImportDiffs",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ImportId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LineNumber = table.Column<int>(type: "int", nullable: false),
                    KindId = table.Column<byte>(type: "tinyint", nullable: false),
                    TargetPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CodeValue = table.Column<string>(type: "varchar(35)", unicode: false, maxLength: 35, nullable: true, collation: "Latin1_General_100_BIN2"),
                    Before = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    After = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Published = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    BaselineVersion = table.Column<long>(type: "bigint", nullable: true),
                    RequiresDecision = table.Column<bool>(type: "bit", nullable: false),
                    DecisionId = table.Column<byte>(type: "tinyint", nullable: true),
                    DecidedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    ApplyStatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    ApplyError = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ImportDiffs", x => x.Id)
                        .Annotation("SqlServer:Clustered", false);
                    table.CheckConstraint("CK_ImportDiffs_ApplyStatusId", "[ApplyStatusId] IN (1, 2, 3, 4)");
                    table.CheckConstraint("CK_ImportDiffs_DecisionId", "[DecisionId] IS NULL OR [DecisionId] IN (1, 2)");
                    table.CheckConstraint("CK_ImportDiffs_KindId", "[KindId] IN (1, 2, 3, 4, 5)");
                    table.ForeignKey(
                        name: "FK_ImportDiffs_ImportId",
                        column: x => x.ImportId,
                        principalSchema: "mdm_geo",
                        principalTable: "ImportBatches",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ImportDiffs_TargetPlaceId",
                        column: x => x.TargetPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ImportFiles",
                schema: "mdm_geo",
                columns: table => new
                {
                    ImportId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Content = table.Column<byte[]>(type: "varbinary(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ImportFiles", x => x.ImportId);
                    table.ForeignKey(
                        name: "FK_ImportFiles_ImportId",
                        column: x => x.ImportId,
                        principalSchema: "mdm_geo",
                        principalTable: "ImportBatches",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_GeoPlaces_PointSourceLicenseId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                column: "PointSourceLicenseId");

            migrationBuilder.CreateIndex(
                name: "IX_GeoPlaces_TradeLocations",
                schema: "mdm_geo",
                table: "GeoPlaces",
                column: "PathSegment",
                filter: "[TypeId] = 4");

            migrationBuilder.AddCheckConstraint(
                name: "CK_GeoPlaces_Point",
                schema: "mdm_geo",
                table: "GeoPlaces",
                sql: "([Latitude] IS NULL AND [Longitude] IS NULL AND [PointPrecisionId] IS NULL AND [PointSourceLicenseId] IS NULL) OR ([Latitude] IS NOT NULL AND [Longitude] IS NOT NULL AND [Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180 AND [PointPrecisionId] IS NOT NULL AND [PointSourceLicenseId] IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_GeoPlaces_Trade",
                schema: "mdm_geo",
                table: "GeoPlaces",
                sql: "([TypeId] = 4 AND [UneceStatusId] IS NOT NULL AND [TradeOriginId] IS NOT NULL) OR ([TypeId] <> 4 AND [UneceStatusId] IS NULL AND [UneceStatusDate] IS NULL AND [IataCode] IS NULL AND [TradeOriginId] IS NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_GeoPlaces_TradeOriginId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                sql: "[TradeOriginId] IN (1, 2)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_GeoPlaces_UneceStatusId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                sql: "[UneceStatusId] IN (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)");

            migrationBuilder.CreateIndex(
                name: "IX_ImportBatches_StatusId_UploadedAt",
                schema: "mdm_geo",
                table: "ImportBatches",
                columns: new[] { "StatusId", "UploadedAt" });

            migrationBuilder.CreateIndex(
                name: "UX_ImportBatches_Source_Sha256_Open",
                schema: "mdm_geo",
                table: "ImportBatches",
                columns: new[] { "SourceLicenseId", "FileSha256" },
                unique: true,
                filter: "[StatusId] <> 4 AND [StatusId] <> 9");

            migrationBuilder.CreateIndex(
                name: "IX_ImportDiffs_ImportId_KindId",
                schema: "mdm_geo",
                table: "ImportDiffs",
                columns: new[] { "ImportId", "KindId", "LineNumber" });

            migrationBuilder.CreateIndex(
                name: "IX_ImportDiffs_TargetPlaceId",
                schema: "mdm_geo",
                table: "ImportDiffs",
                column: "TargetPlaceId");

            migrationBuilder.CreateIndex(
                name: "UX_ImportDiffs_ImportId_Line",
                schema: "mdm_geo",
                table: "ImportDiffs",
                columns: new[] { "ImportId", "LineNumber", "Id" },
                unique: true)
                .Annotation("SqlServer:Clustered", true);

            migrationBuilder.CreateIndex(
                name: "IX_OutboxMessages_Pending",
                schema: "mdm",
                table: "OutboxMessages",
                column: "Position",
                filter: "[PublishedAt] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_OutboxMessages_Stream_Key",
                schema: "mdm",
                table: "OutboxMessages",
                columns: new[] { "Stream", "Key" });

            migrationBuilder.CreateIndex(
                name: "IX_TradeLocationFunctions_FunctionCode",
                schema: "mdm_geo",
                table: "TradeLocationFunctions",
                column: "FunctionCode");

            migrationBuilder.AddForeignKey(
                name: "FK_GeoPlaces_PointSourceLicenseId",
                schema: "mdm_geo",
                table: "GeoPlaces",
                column: "PointSourceLicenseId",
                principalSchema: "mdm_geo",
                principalTable: "SourceLicenses",
                principalColumn: "Id");

            // La fuente y el esquema; los puertos llegan por importación.
            GeographySeed.InsertTradeCatalog(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Los puertos importados no caben en el esquema anterior.
            migrationBuilder.Sql(
                """
                DELETE FROM [mdm_geo].[ImportFiles];
                DELETE FROM [mdm_geo].[ImportDiffs];
                DELETE FROM [mdm_geo].[ImportBatches];
                DELETE FROM [mdm_geo].[TradeLocationFunctions];
                DELETE FROM [mdm_geo].[GeoPlaceNames] WHERE [GeoPlaceId] IN (SELECT [Id] FROM [mdm_geo].[GeoPlaces] WHERE [TypeId] = 4);
                DELETE FROM [mdm_geo].[OfficialCodes] WHERE [GeoPlaceId] IN (SELECT [Id] FROM [mdm_geo].[GeoPlaces] WHERE [TypeId] = 4);
                DELETE FROM [mdm_geo].[GeoPlaces] WHERE [TypeId] = 4;
                DELETE FROM [mdm_geo].[CodeSchemes] WHERE [Code] = 'UN-LOCODE';
                DELETE FROM [mdm_geo].[SourceLicenses] WHERE [Code] = 'UNECE';
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_GeoPlaces_PointSourceLicenseId",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropTable(
                name: "ImportDiffs",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "ImportFiles",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "OutboxMessages",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "TradeLocationFunctions",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "ImportBatches",
                schema: "mdm_geo");

            migrationBuilder.DropIndex(
                name: "IX_GeoPlaces_PointSourceLicenseId",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropIndex(
                name: "IX_GeoPlaces_TradeLocations",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropCheckConstraint(
                name: "CK_GeoPlaces_Point",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropCheckConstraint(
                name: "CK_GeoPlaces_Trade",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropCheckConstraint(
                name: "CK_GeoPlaces_TradeOriginId",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropCheckConstraint(
                name: "CK_GeoPlaces_UneceStatusId",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropColumn(
                name: "IataCode",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropColumn(
                name: "Latitude",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropColumn(
                name: "Longitude",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropColumn(
                name: "PointPrecisionId",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropColumn(
                name: "PointSourceLicenseId",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropColumn(
                name: "PointSourceVersion",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropColumn(
                name: "TradeOriginId",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropColumn(
                name: "UneceStatusDate",
                schema: "mdm_geo",
                table: "GeoPlaces");

            migrationBuilder.DropColumn(
                name: "UneceStatusId",
                schema: "mdm_geo",
                table: "GeoPlaces");
        }
    }
}

using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class LugaresDeGeografia : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CountryTerritorialSchemas",
                schema: "mdm_geo",
                columns: table => new
                {
                    CountryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UsesPostalCode = table.Column<bool>(type: "bit", nullable: false),
                    PostalCodePattern = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CountryTerritorialSchemas", x => x.CountryId);
                    table.CheckConstraint("CK_CountryTerritorialSchemas_PostalPattern", "[UsesPostalCode] = 0 OR [PostalCodePattern] IS NOT NULL");
                    table.CheckConstraint("CK_CountryTerritorialSchemas_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_CountryTerritorialSchemas_CountryId",
                        column: x => x.CountryId,
                        principalSchema: "mdm_geo",
                        principalTable: "Countries",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "GeoPlaces",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TypeId = table.Column<byte>(type: "tinyint", nullable: false),
                    CountryPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ParentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LevelOrder = table.Column<byte>(type: "tinyint", nullable: true),
                    PathSegment = table.Column<string>(type: "varchar(40)", unicode: false, maxLength: 40, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Path = table.Column<string>(type: "varchar(400)", unicode: false, maxLength: 400, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Depth = table.Column<byte>(type: "tinyint", nullable: false),
                    OfficialName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    NormalizedName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_BIN2"),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: true),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GeoPlaces", x => x.Id);
                    table.CheckConstraint("CK_GeoPlaces_CountrySelf", "[TypeId] <> 1 OR [CountryPlaceId] = [Id]");
                    table.CheckConstraint("CK_GeoPlaces_HistoricalValidTo", "[StatusId] <> 3 OR [ValidTo] IS NOT NULL");
                    table.CheckConstraint("CK_GeoPlaces_LevelOrder", "([TypeId] = 1 AND [LevelOrder] = 0) OR ([TypeId] = 2 AND [LevelOrder] BETWEEN 1 AND 6) OR ([TypeId] IN (3, 4) AND [LevelOrder] IS NULL)");
                    table.CheckConstraint("CK_GeoPlaces_ParentRoot", "([TypeId] = 1 AND [ParentId] IS NULL) OR ([TypeId] <> 1 AND [ParentId] IS NOT NULL)");
                    table.CheckConstraint("CK_GeoPlaces_StatusId", "[StatusId] IN (1, 2, 3)");
                    table.CheckConstraint("CK_GeoPlaces_TypeId", "[TypeId] IN (1, 2, 3, 4)");
                    table.CheckConstraint("CK_GeoPlaces_Validity", "[ValidTo] IS NULL OR [ValidFrom] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.CheckConstraint("CK_GeoPlaces_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_GeoPlaces_CountryPlaceId",
                        column: x => x.CountryPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_GeoPlaces_ParentId",
                        column: x => x.ParentId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "SourceLicenses",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(20)", unicode: false, maxLength: 20, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Authority = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    LicenseName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    LicenseUrl = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    AttributionText = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    RedistributionId = table.Column<byte>(type: "tinyint", nullable: false),
                    ConfirmedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    EvidenceRef = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SourceLicenses", x => x.Id);
                    table.CheckConstraint("CK_SourceLicenses_Evidence", "[RedistributionId] = 1 OR ([ConfirmedOn] IS NOT NULL AND [EvidenceRef] IS NOT NULL)");
                    table.CheckConstraint("CK_SourceLicenses_RedistributionId", "[RedistributionId] IN (1, 2, 3)");
                    table.CheckConstraint("CK_SourceLicenses_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "CodeSchemes",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(30)", unicode: false, maxLength: 30, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    Authority = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    CountryPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AppliesToCountry = table.Column<bool>(type: "bit", nullable: false),
                    AppliesToAdministrativeDivision = table.Column<bool>(type: "bit", nullable: false),
                    AppliesToLocality = table.Column<bool>(type: "bit", nullable: false),
                    AppliesToTradeLocation = table.Column<bool>(type: "bit", nullable: false),
                    ValuePattern = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    MaxLength = table.Column<byte>(type: "tinyint", nullable: false),
                    PrefixRuleId = table.Column<byte>(type: "tinyint", nullable: false),
                    IsCanonical = table.Column<bool>(type: "bit", nullable: false),
                    DefaultSourceLicenseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CodeSchemes", x => x.Id);
                    table.CheckConstraint("CK_CodeSchemes_AppliesTo", "[AppliesToCountry] = 1 OR [AppliesToAdministrativeDivision] = 1 OR [AppliesToLocality] = 1 OR [AppliesToTradeLocation] = 1");
                    table.CheckConstraint("CK_CodeSchemes_MaxLength", "[MaxLength] BETWEEN 1 AND 35");
                    table.CheckConstraint("CK_CodeSchemes_PrefixRuleId", "[PrefixRuleId] IN (0, 1, 2)");
                    table.CheckConstraint("CK_CodeSchemes_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_CodeSchemes_CountryPlaceId",
                        column: x => x.CountryPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_CodeSchemes_DefaultSourceLicenseId",
                        column: x => x.DefaultSourceLicenseId,
                        principalSchema: "mdm_geo",
                        principalTable: "SourceLicenses",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "GeoPlaceNames",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    GeoPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    NormalizedName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_BIN2"),
                    LanguageCode = table.Column<string>(type: "varchar(8)", unicode: false, maxLength: 8, nullable: false),
                    KindId = table.Column<byte>(type: "tinyint", nullable: false),
                    IsPreferred = table.Column<bool>(type: "bit", nullable: false),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: true),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
                    SourceLicenseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SourceVersion = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GeoPlaceNames", x => x.Id);
                    table.CheckConstraint("CK_GeoPlaceNames_KindId", "[KindId] IN (1, 2, 3, 4, 5, 6)");
                    table.CheckConstraint("CK_GeoPlaceNames_Validity", "[ValidTo] IS NULL OR [ValidFrom] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.ForeignKey(
                        name: "FK_GeoPlaceNames_GeoPlaceId",
                        column: x => x.GeoPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_GeoPlaceNames_SourceLicenseId",
                        column: x => x.SourceLicenseId,
                        principalSchema: "mdm_geo",
                        principalTable: "SourceLicenses",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "CountryTerritorialLevels",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CountryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LevelOrder = table.Column<byte>(type: "tinyint", nullable: false),
                    CanonicalLabel = table.Column<string>(type: "char(4)", unicode: false, fixedLength: true, maxLength: 4, nullable: false, collation: "Latin1_General_100_BIN2"),
                    LocalLabel = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    CanonicalSchemeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    IsAddressLevel = table.Column<bool>(type: "bit", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CountryTerritorialLevels", x => x.Id);
                    table.CheckConstraint("CK_CountryTerritorialLevels_CanonicalLabel", "[CanonicalLabel] = CONCAT('ADM', [LevelOrder])");
                    table.CheckConstraint("CK_CountryTerritorialLevels_LevelOrder", "[LevelOrder] BETWEEN 1 AND 6");
                    table.ForeignKey(
                        name: "FK_CountryTerritorialLevels_CanonicalSchemeId",
                        column: x => x.CanonicalSchemeId,
                        principalSchema: "mdm_geo",
                        principalTable: "CodeSchemes",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_CountryTerritorialLevels_CountryId",
                        column: x => x.CountryId,
                        principalSchema: "mdm_geo",
                        principalTable: "CountryTerritorialSchemas",
                        principalColumn: "CountryId");
                });

            migrationBuilder.CreateTable(
                name: "OfficialCodes",
                schema: "mdm_geo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    GeoPlaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SchemeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Value = table.Column<string>(type: "varchar(35)", unicode: false, maxLength: 35, nullable: false, collation: "Latin1_General_100_BIN2"),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: true),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true),
                    SourceLicenseId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SourceVersion = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    CreatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: false),
                    UpdatedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    AuditTimeSpan = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OfficialCodes", x => x.Id);
                    table.CheckConstraint("CK_OfficialCodes_Validity", "[ValidTo] IS NULL OR [ValidFrom] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.ForeignKey(
                        name: "FK_OfficialCodes_GeoPlaceId",
                        column: x => x.GeoPlaceId,
                        principalSchema: "mdm_geo",
                        principalTable: "GeoPlaces",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_OfficialCodes_SchemeId",
                        column: x => x.SchemeId,
                        principalSchema: "mdm_geo",
                        principalTable: "CodeSchemes",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_OfficialCodes_SourceLicenseId",
                        column: x => x.SourceLicenseId,
                        principalSchema: "mdm_geo",
                        principalTable: "SourceLicenses",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_CodeSchemes_CountryPlaceId",
                schema: "mdm_geo",
                table: "CodeSchemes",
                column: "CountryPlaceId");

            migrationBuilder.CreateIndex(
                name: "IX_CodeSchemes_DefaultSourceLicenseId",
                schema: "mdm_geo",
                table: "CodeSchemes",
                column: "DefaultSourceLicenseId");

            migrationBuilder.CreateIndex(
                name: "UX_CodeSchemes_Code",
                schema: "mdm_geo",
                table: "CodeSchemes",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CountryTerritorialLevels_CanonicalSchemeId",
                schema: "mdm_geo",
                table: "CountryTerritorialLevels",
                column: "CanonicalSchemeId");

            migrationBuilder.CreateIndex(
                name: "UX_CountryTerritorialLevels_CountryId_AddressLevel",
                schema: "mdm_geo",
                table: "CountryTerritorialLevels",
                column: "CountryId",
                unique: true,
                filter: "[IsAddressLevel] = 1");

            migrationBuilder.CreateIndex(
                name: "UX_CountryTerritorialLevels_CountryId_LevelOrder",
                schema: "mdm_geo",
                table: "CountryTerritorialLevels",
                columns: new[] { "CountryId", "LevelOrder" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_GeoPlaceNames_GeoPlaceId",
                schema: "mdm_geo",
                table: "GeoPlaceNames",
                column: "GeoPlaceId");

            migrationBuilder.CreateIndex(
                name: "IX_GeoPlaceNames_NormalizedName",
                schema: "mdm_geo",
                table: "GeoPlaceNames",
                column: "NormalizedName")
                .Annotation("SqlServer:Include", new[] { "GeoPlaceId", "ValidFrom", "ValidTo" });

            migrationBuilder.CreateIndex(
                name: "IX_GeoPlaceNames_SourceLicenseId",
                schema: "mdm_geo",
                table: "GeoPlaceNames",
                column: "SourceLicenseId");

            migrationBuilder.CreateIndex(
                name: "UX_GeoPlaceNames_GeoPlaceId_Language_Official_Open",
                schema: "mdm_geo",
                table: "GeoPlaceNames",
                columns: new[] { "GeoPlaceId", "LanguageCode" },
                unique: true,
                filter: "[KindId] = 1 AND [ValidTo] IS NULL");

            migrationBuilder.CreateIndex(
                name: "UX_GeoPlaceNames_Place_Lang_Kind_Name_Open",
                schema: "mdm_geo",
                table: "GeoPlaceNames",
                columns: new[] { "GeoPlaceId", "LanguageCode", "KindId", "NormalizedName" },
                unique: true,
                filter: "[ValidTo] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_GeoPlaces_Country_Type_Level_Status",
                schema: "mdm_geo",
                table: "GeoPlaces",
                columns: new[] { "CountryPlaceId", "TypeId", "LevelOrder", "StatusId" });

            migrationBuilder.CreateIndex(
                name: "IX_GeoPlaces_NormalizedName",
                schema: "mdm_geo",
                table: "GeoPlaces",
                column: "NormalizedName");

            migrationBuilder.CreateIndex(
                name: "UX_GeoPlaces_ParentId_PathSegment",
                schema: "mdm_geo",
                table: "GeoPlaces",
                columns: new[] { "ParentId", "PathSegment" },
                unique: true,
                filter: "[ParentId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "UX_GeoPlaces_Path",
                schema: "mdm_geo",
                table: "GeoPlaces",
                column: "Path",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OfficialCodes_GeoPlaceId",
                schema: "mdm_geo",
                table: "OfficialCodes",
                column: "GeoPlaceId");

            migrationBuilder.CreateIndex(
                name: "IX_OfficialCodes_SourceLicenseId",
                schema: "mdm_geo",
                table: "OfficialCodes",
                column: "SourceLicenseId");

            migrationBuilder.CreateIndex(
                name: "IX_OfficialCodes_Value",
                schema: "mdm_geo",
                table: "OfficialCodes",
                column: "Value");

            migrationBuilder.CreateIndex(
                name: "UX_OfficialCodes_GeoPlaceId_SchemeId_Open",
                schema: "mdm_geo",
                table: "OfficialCodes",
                columns: new[] { "GeoPlaceId", "SchemeId" },
                unique: true,
                filter: "[ValidTo] IS NULL");

            migrationBuilder.CreateIndex(
                name: "UX_OfficialCodes_SchemeId_Value",
                schema: "mdm_geo",
                table: "OfficialCodes",
                columns: new[] { "SchemeId", "Value" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_SourceLicenses_Code",
                schema: "mdm_geo",
                table: "SourceLicenses",
                column: "Code",
                unique: true);

            GeographySeed.Insert(migrationBuilder);

            migrationBuilder.AddForeignKey(
                name: "FK_Countries_Id",
                schema: "mdm_geo",
                table: "Countries",
                column: "Id",
                principalSchema: "mdm_geo",
                principalTable: "GeoPlaces",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Countries_Id",
                schema: "mdm_geo",
                table: "Countries");

            migrationBuilder.DropTable(
                name: "CountryTerritorialLevels",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "GeoPlaceNames",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "OfficialCodes",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "CountryTerritorialSchemas",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "CodeSchemes",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "GeoPlaces",
                schema: "mdm_geo");

            migrationBuilder.DropTable(
                name: "SourceLicenses",
                schema: "mdm_geo");
        }
    }
}

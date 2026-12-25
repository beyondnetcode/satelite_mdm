using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class SociosDeNegocio : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "EstablishmentKinds",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    IsSupported = table.Column<bool>(type: "bit", nullable: false),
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
                    table.PrimaryKey("PK_EstablishmentKinds", x => x.Code);
                    table.CheckConstraint("CK_EstablishmentKinds_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "IdentifierSchemes",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    CountryCode = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: false, collation: "Latin1_General_100_BIN2"),
                    IssuingAuthority = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Pattern = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    MinLength = table.Column<byte>(type: "tinyint", nullable: false),
                    MaxLength = table.Column<byte>(type: "tinyint", nullable: false),
                    FormatHint = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Example = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    IsFiscal = table.Column<bool>(type: "bit", nullable: false),
                    Iso6523Icd = table.Column<string>(type: "char(4)", unicode: false, fixedLength: true, maxLength: 4, nullable: true),
                    AllowsOrganization = table.Column<bool>(type: "bit", nullable: false),
                    AllowsPerson = table.Column<bool>(type: "bit", nullable: false),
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
                    table.PrimaryKey("PK_IdentifierSchemes", x => x.Code);
                    table.CheckConstraint("CK_IdentifierSchemes_Length", "[MinLength] >= 1 AND [MaxLength] >= [MinLength] AND [MaxLength] <= 50");
                    table.CheckConstraint("CK_IdentifierSchemes_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "Parties",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TypeId = table.Column<byte>(type: "tinyint", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    LegalName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    TradeName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true, collation: "Latin1_General_100_CI_AS"),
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
                    table.PrimaryKey("PK_Parties", x => x.Id);
                    table.UniqueConstraint("AK_Parties_TenantId_Id", x => new { x.TenantId, x.Id });
                    table.CheckConstraint("CK_Parties_StatusId", "[StatusId] IN (1, 2, 3, 4)");
                    table.CheckConstraint("CK_Parties_TypeId", "[TypeId] IN (1, 2)");
                    table.CheckConstraint("CK_Parties_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_Parties_tenant_TenantId",
                        column: x => x.TenantId,
                        principalSchema: "mdm",
                        principalTable: "tenant",
                        principalColumn: "SsmTenantParentId");
                });

            migrationBuilder.CreateTable(
                name: "PartyClassificationSchemes",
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
                    table.PrimaryKey("PK_PartyClassificationSchemes", x => x.Code);
                    table.CheckConstraint("CK_PartyClassificationSchemes_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "PartyRoleTypes",
                schema: "mdm",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    UnEdifact3035Code = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: true),
                    AllowsOrganization = table.Column<bool>(type: "bit", nullable: false),
                    AllowsPerson = table.Column<bool>(type: "bit", nullable: false),
                    RequiresFiscalIdentifier = table.Column<bool>(type: "bit", nullable: false),
                    NatureId = table.Column<byte>(type: "tinyint", nullable: false),
                    AllowsBusinessUnits = table.Column<bool>(type: "bit", nullable: false),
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
                    table.PrimaryKey("PK_PartyRoleTypes", x => x.Code);
                    table.CheckConstraint("CK_PartyRoleTypes_NatureId", "[NatureId] IN (1, 2)");
                    table.CheckConstraint("CK_PartyRoleTypes_Version", "[Version] >= 1");
                });

            migrationBuilder.CreateTable(
                name: "Establishments",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    KindCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false, collation: "Latin1_General_100_CI_AS"),
                    TaxEstablishmentCode = table.Column<string>(type: "char(4)", unicode: false, fixedLength: true, maxLength: 4, nullable: true),
                    IsPrincipal = table.Column<bool>(type: "bit", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    IsClosed = table.Column<bool>(type: "bit", nullable: false),
                    ClosedAt = table.Column<DateTimeOffset>(type: "datetimeoffset(3)", nullable: true),
                    ClosedBy = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    AddressLine1 = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    AddressLine2 = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    AddressCountryCode = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Ubigeo = table.Column<string>(type: "char(6)", unicode: false, fixedLength: true, maxLength: 6, nullable: true),
                    Department = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    Province = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    District = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    PostalCode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    AddressReference = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Establishments", x => x.Id);
                    table.CheckConstraint("CK_Establishments_Closure", "([IsClosed] = 0 AND [ClosedAt] IS NULL AND [ClosedBy] IS NULL) OR ([IsClosed] = 1 AND [ClosedAt] IS NOT NULL AND [IsActive] = 0)");
                    table.ForeignKey(
                        name: "FK_Establishments_KindCode",
                        column: x => x.KindCode,
                        principalSchema: "mdm",
                        principalTable: "EstablishmentKinds",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_Establishments_PartyId",
                        columns: x => new { x.TenantId, x.PartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                });

            migrationBuilder.CreateTable(
                name: "PartyIdentifiers",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CountryCode = table.Column<string>(type: "char(2)", unicode: false, fixedLength: true, maxLength: 2, nullable: false, collation: "Latin1_General_100_BIN2"),
                    SchemeCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Value = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    IsPrimary = table.Column<bool>(type: "bit", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PartyIdentifiers", x => x.Id);
                    table.CheckConstraint("CK_PartyIdentifiers_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.ForeignKey(
                        name: "FK_PartyIdentifiers_PartyId",
                        columns: x => new { x.TenantId, x.PartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_PartyIdentifiers_SchemeCode",
                        column: x => x.SchemeCode,
                        principalSchema: "mdm",
                        principalTable: "IdentifierSchemes",
                        principalColumn: "Code");
                });

            migrationBuilder.CreateTable(
                name: "PartyClassificationValues",
                schema: "mdm",
                columns: table => new
                {
                    SchemeCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Code = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Position = table.Column<short>(type: "smallint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PartyClassificationValues", x => new { x.SchemeCode, x.Code });
                    table.ForeignKey(
                        name: "FK_PartyClassificationValues_SchemeCode",
                        column: x => x.SchemeCode,
                        principalSchema: "mdm",
                        principalTable: "PartyClassificationSchemes",
                        principalColumn: "Code");
                });

            migrationBuilder.CreateTable(
                name: "PartyRoles",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RoleTypeCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    StatusId = table.Column<byte>(type: "tinyint", nullable: false),
                    CompanyPartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PartyRoles", x => x.Id);
                    table.CheckConstraint("CK_PartyRoles_Company", "[CompanyPartyId] IS NULL OR ([CompanyPartyId] <> [PartyId] AND [RoleTypeCode] <> 'INTERNAL_COMPANY')");
                    table.CheckConstraint("CK_PartyRoles_StatusId", "[StatusId] IN (1, 2, 3)");
                    table.CheckConstraint("CK_PartyRoles_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.ForeignKey(
                        name: "FK_PartyRoles_CompanyPartyId",
                        columns: x => new { x.TenantId, x.CompanyPartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_PartyRoles_PartyId",
                        columns: x => new { x.TenantId, x.PartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_PartyRoles_RoleTypeCode",
                        column: x => x.RoleTypeCode,
                        principalSchema: "mdm",
                        principalTable: "PartyRoleTypes",
                        principalColumn: "Code");
                });

            migrationBuilder.CreateTable(
                name: "EstablishmentPurposes",
                schema: "mdm",
                columns: table => new
                {
                    EstablishmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PurposeId = table.Column<byte>(type: "tinyint", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    IsDefault = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EstablishmentPurposes", x => new { x.EstablishmentId, x.PurposeId });
                    table.CheckConstraint("CK_EstablishmentPurposes_PurposeId", "[PurposeId] IN (1, 2, 3, 4)");
                    table.ForeignKey(
                        name: "FK_EstablishmentPurposes_EstablishmentId",
                        column: x => x.EstablishmentId,
                        principalSchema: "mdm",
                        principalTable: "Establishments",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "PartyClassifications",
                schema: "mdm",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SchemeCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    ValueCode = table.Column<string>(type: "varchar(50)", unicode: false, maxLength: 50, nullable: false, collation: "Latin1_General_100_BIN2"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ValidFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    ValidTo = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PartyClassifications", x => x.Id);
                    table.CheckConstraint("CK_PartyClassifications_Validity", "[ValidTo] IS NULL OR [ValidTo] >= [ValidFrom]");
                    table.ForeignKey(
                        name: "FK_PartyClassifications_PartyId",
                        columns: x => new { x.TenantId, x.PartyId },
                        principalSchema: "mdm",
                        principalTable: "Parties",
                        principalColumns: new[] { "TenantId", "Id" });
                    table.ForeignKey(
                        name: "FK_PartyClassifications_Value",
                        columns: x => new { x.SchemeCode, x.ValueCode },
                        principalSchema: "mdm",
                        principalTable: "PartyClassificationValues",
                        principalColumns: new[] { "SchemeCode", "Code" });
                });

            migrationBuilder.CreateIndex(
                name: "IX_Establishments_KindCode",
                schema: "mdm",
                table: "Establishments",
                column: "KindCode");

            migrationBuilder.CreateIndex(
                name: "IX_Establishments_TenantId_PartyId",
                schema: "mdm",
                table: "Establishments",
                columns: new[] { "TenantId", "PartyId" });

            migrationBuilder.CreateIndex(
                name: "UX_Establishments_PartyId_Code",
                schema: "mdm",
                table: "Establishments",
                columns: new[] { "PartyId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_Establishments_PartyId_Principal",
                schema: "mdm",
                table: "Establishments",
                column: "PartyId",
                unique: true,
                filter: "[IsPrincipal] = 1 AND [IsActive] = 1 AND [IsClosed] = 0");

            migrationBuilder.CreateIndex(
                name: "IX_Parties_TenantId_LegalName",
                schema: "mdm",
                table: "Parties",
                columns: new[] { "TenantId", "LegalName" });

            migrationBuilder.CreateIndex(
                name: "UX_Parties_TenantId_Code",
                schema: "mdm",
                table: "Parties",
                columns: new[] { "TenantId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PartyClassifications_SchemeCode_ValueCode",
                schema: "mdm",
                table: "PartyClassifications",
                columns: new[] { "SchemeCode", "ValueCode" });

            migrationBuilder.CreateIndex(
                name: "IX_PartyClassifications_TenantId_PartyId",
                schema: "mdm",
                table: "PartyClassifications",
                columns: new[] { "TenantId", "PartyId" });

            migrationBuilder.CreateIndex(
                name: "IX_PartyIdentifiers_SchemeCode",
                schema: "mdm",
                table: "PartyIdentifiers",
                column: "SchemeCode");

            migrationBuilder.CreateIndex(
                name: "IX_PartyIdentifiers_TenantId_PartyId",
                schema: "mdm",
                table: "PartyIdentifiers",
                columns: new[] { "TenantId", "PartyId" });

            migrationBuilder.CreateIndex(
                name: "UX_PartyIdentifiers_TenantId_Key",
                schema: "mdm",
                table: "PartyIdentifiers",
                columns: new[] { "TenantId", "CountryCode", "SchemeCode", "Value" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PartyRoles_RoleTypeCode",
                schema: "mdm",
                table: "PartyRoles",
                column: "RoleTypeCode");

            migrationBuilder.CreateIndex(
                name: "IX_PartyRoles_TenantId_CompanyPartyId",
                schema: "mdm",
                table: "PartyRoles",
                columns: new[] { "TenantId", "CompanyPartyId" });

            migrationBuilder.CreateIndex(
                name: "IX_PartyRoles_TenantId_PartyId",
                schema: "mdm",
                table: "PartyRoles",
                columns: new[] { "TenantId", "PartyId" });

            migrationBuilder.CreateIndex(
                name: "IX_PartyRoles_TenantId_RoleTypeCode_StatusId",
                schema: "mdm",
                table: "PartyRoles",
                columns: new[] { "TenantId", "RoleTypeCode", "StatusId" });

            PartyCatalogSeed.Insert(migrationBuilder);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "EstablishmentPurposes",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "PartyClassifications",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "PartyIdentifiers",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "PartyRoles",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "Establishments",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "PartyClassificationValues",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "IdentifierSchemes",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "PartyRoleTypes",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "EstablishmentKinds",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "Parties",
                schema: "mdm");

            migrationBuilder.DropTable(
                name: "PartyClassificationSchemes",
                schema: "mdm");
        }
    }
}

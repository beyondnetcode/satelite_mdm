using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>La región del tenant pasa de ocho columnas de <c>mdm.tenant</c> a su tabla, con sus datos (G-770, Doukast.Tenancy.Projection 0.5.0).</summary>
    public partial class RegionDelTenantEnSuTabla : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "TenantRegion",
                schema: "mdm",
                columns: table => new
                {
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CountryCode = table.Column<string>(type: "nvarchar(2)", maxLength: 2, nullable: false),
                    TimeZone = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    FormatLocale = table.Column<string>(type: "nvarchar(35)", maxLength: 35, nullable: false),
                    DateFormat = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    ClockCycle = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    WeekStart = table.Column<int>(type: "int", nullable: false),
                    CurrencyCode = table.Column<string>(type: "nvarchar(3)", maxLength: 3, nullable: false),
                    MeasurementSystem = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TenantRegion", x => x.TenantId);
                    table.ForeignKey(
                        name: "FK_TenantRegion_tenant_TenantId",
                        column: x => x.TenantId,
                        principalSchema: "mdm",
                        principalTable: "tenant",
                        principalColumn: "SsmTenantParentId",
                        onDelete: ReferentialAction.Cascade);
                });

            // EF quitaba las columnas sin copiarlas: los estados ya aplicados no se repiten, así que la región se perdería.
            // EXEC: el lote se compila aparte y no falla en un guion que se repite cuando las columnas ya no están.
            migrationBuilder.Sql(
                """
                EXEC(N'INSERT INTO [mdm].[TenantRegion] ([TenantId], [CountryCode], [TimeZone], [FormatLocale], [DateFormat], [ClockCycle], [WeekStart], [CurrencyCode], [MeasurementSystem])
                SELECT [SsmTenantParentId], [RegionCountryCode], [RegionTimeZone], [RegionFormatLocale], [RegionDateFormat], [RegionClockCycle], [RegionWeekStart], [RegionCurrencyCode], [RegionMeasurementSystem]
                FROM [mdm].[tenant] WHERE [RegionCountryCode] IS NOT NULL;');
                """);

            migrationBuilder.DropColumn(
                name: "RegionClockCycle",
                schema: "mdm",
                table: "tenant");

            migrationBuilder.DropColumn(
                name: "RegionCountryCode",
                schema: "mdm",
                table: "tenant");

            migrationBuilder.DropColumn(
                name: "RegionCurrencyCode",
                schema: "mdm",
                table: "tenant");

            migrationBuilder.DropColumn(
                name: "RegionDateFormat",
                schema: "mdm",
                table: "tenant");

            migrationBuilder.DropColumn(
                name: "RegionFormatLocale",
                schema: "mdm",
                table: "tenant");

            migrationBuilder.DropColumn(
                name: "RegionMeasurementSystem",
                schema: "mdm",
                table: "tenant");

            migrationBuilder.DropColumn(
                name: "RegionTimeZone",
                schema: "mdm",
                table: "tenant");

            migrationBuilder.DropColumn(
                name: "RegionWeekStart",
                schema: "mdm",
                table: "tenant");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "RegionClockCycle",
                schema: "mdm",
                table: "tenant",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RegionCountryCode",
                schema: "mdm",
                table: "tenant",
                type: "nvarchar(2)",
                maxLength: 2,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RegionCurrencyCode",
                schema: "mdm",
                table: "tenant",
                type: "nvarchar(3)",
                maxLength: 3,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RegionDateFormat",
                schema: "mdm",
                table: "tenant",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RegionFormatLocale",
                schema: "mdm",
                table: "tenant",
                type: "nvarchar(35)",
                maxLength: 35,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RegionMeasurementSystem",
                schema: "mdm",
                table: "tenant",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RegionTimeZone",
                schema: "mdm",
                table: "tenant",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RegionWeekStart",
                schema: "mdm",
                table: "tenant",
                type: "int",
                nullable: true);

            migrationBuilder.Sql(
                """
                EXEC(N'UPDATE t SET t.[RegionCountryCode] = r.[CountryCode], t.[RegionTimeZone] = r.[TimeZone], t.[RegionFormatLocale] = r.[FormatLocale], t.[RegionDateFormat] = r.[DateFormat], t.[RegionClockCycle] = r.[ClockCycle], t.[RegionWeekStart] = r.[WeekStart], t.[RegionCurrencyCode] = r.[CurrencyCode], t.[RegionMeasurementSystem] = r.[MeasurementSystem]
                FROM [mdm].[tenant] t JOIN [mdm].[TenantRegion] r ON r.[TenantId] = t.[SsmTenantParentId];');
                """);

            migrationBuilder.DropTable(
                name: "TenantRegion",
                schema: "mdm");
        }
    }
}

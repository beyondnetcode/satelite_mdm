using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>De quién colgaba un lugar antes de cambiar de padre (G-747). Lo ya aplicado queda sin dato: esas lecturas siguen dando el padre de hoy.</summary>
    public partial class PadreAnteriorDelLugar : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "PreviousParentId",
                schema: "mdm_geo",
                table: "SuccessionParticipants",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_SuccessionParticipants_PreviousParentId",
                schema: "mdm_geo",
                table: "SuccessionParticipants",
                column: "PreviousParentId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_SuccessionParticipants_PreviousParent",
                schema: "mdm_geo",
                table: "SuccessionParticipants",
                sql: "[PreviousParentId] IS NULL OR ([NewParentId] IS NOT NULL AND [AppliedAt] IS NOT NULL)");

            migrationBuilder.AddForeignKey(
                name: "FK_SuccessionParticipants_PreviousParentId",
                schema: "mdm_geo",
                table: "SuccessionParticipants",
                column: "PreviousParentId",
                principalSchema: "mdm_geo",
                principalTable: "GeoPlaces",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_SuccessionParticipants_PreviousParentId",
                schema: "mdm_geo",
                table: "SuccessionParticipants");

            migrationBuilder.DropIndex(
                name: "IX_SuccessionParticipants_PreviousParentId",
                schema: "mdm_geo",
                table: "SuccessionParticipants");

            migrationBuilder.DropCheckConstraint(
                name: "CK_SuccessionParticipants_PreviousParent",
                schema: "mdm_geo",
                table: "SuccessionParticipants");

            migrationBuilder.DropColumn(
                name: "PreviousParentId",
                schema: "mdm_geo",
                table: "SuccessionParticipants");
        }
    }
}

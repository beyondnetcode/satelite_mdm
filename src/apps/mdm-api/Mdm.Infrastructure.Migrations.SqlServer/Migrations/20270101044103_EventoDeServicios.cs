using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>Con qué identificador nombra mdm.service.state cada uso de un servicio (G-741, D-120).</summary>
    public partial class EventoDeServicios : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "Id",
                schema: "mdm",
                table: "ServiceUsages",
                type: "uniqueidentifier",
                nullable: false,
                defaultValueSql: "NEWID()");

            migrationBuilder.CreateIndex(
                name: "UX_ServiceUsages_Id",
                schema: "mdm",
                table: "ServiceUsages",
                column: "Id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // La versión anterior no conoce ese topic y se detendría en el primer mensaje: lo suyo sale de la cola.
            migrationBuilder.Sql("DELETE FROM [mdm].[OutboxMessages] WHERE [Stream] = 'service';");

            migrationBuilder.DropIndex(
                name: "UX_ServiceUsages_Id",
                schema: "mdm",
                table: "ServiceUsages");

            migrationBuilder.DropColumn(
                name: "Id",
                schema: "mdm",
                table: "ServiceUsages");
        }
    }
}

using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>
    /// Último borrado de datos que SSM pidió para el tenant (<c>dataResetAt</c>, Doukast.Tenancy.Projection 0.4.0). Las filas
    /// que ya había quedan en nulo: nunca se les ha pedido ninguno.
    /// </summary>
    public partial class BorradoDeDatosDelTenant : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "DataResetAt",
                schema: "mdm",
                table: "tenant",
                type: "datetimeoffset",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DataResetAt",
                schema: "mdm",
                table: "tenant");
        }
    }
}

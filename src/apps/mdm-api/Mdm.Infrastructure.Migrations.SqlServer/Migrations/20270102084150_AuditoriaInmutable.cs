using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mdm.Infrastructure.Migrations.SqlServer.Migrations
{
    /// <summary>
    /// La base rechaza <c>UPDATE</c> y <c>DELETE</c> sobre <c>mdm.AuditEntries</c>, entre quien entre, y cada asiento guarda la correlación de la petición
    /// (D-139, G-670). Solo añade una columna que admite nulo y un trigger que no toca las altas: la versión anterior funciona con ella.
    /// </summary>
    public partial class AuditoriaInmutable : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CorrelationId",
                schema: "mdm",
                table: "AuditEntries",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            // INSTEAD OF: se rechaza antes de tocar ninguna fila. Salta también si la sentencia no afecta a ninguna. En EXEC, porque CREATE TRIGGER
            // tiene que ir solo en su lote y un script idempotente lo mete dentro de un IF.
            migrationBuilder.Sql("""
                EXEC(N'CREATE TRIGGER [mdm].[TR_AuditEntries_AppendOnly] ON [mdm].[AuditEntries]
                INSTEAD OF UPDATE, DELETE
                AS
                BEGIN
                    SET NOCOUNT ON;
                    THROW 51670, N''mdm.AuditEntries es de solo inserción: un asiento de auditoría no se modifica ni se borra.'', 1;
                END;')
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Quitar la columna perdería lo que solo está en ella: se detiene y deja puestas la columna y la protección.
            migrationBuilder.Sql("""
                EXEC(N'IF EXISTS (SELECT 1 FROM [mdm].[AuditEntries] WHERE [CorrelationId] IS NOT NULL)
                BEGIN;
                    THROW 51000, ''Hay asientos de auditoría con la correlación de su petición: deja puesta esta migración, la versión anterior funciona con ella.'', 1;
                END;')
                """);

            // A partir de aquí la base vuelve a admitir UPDATE y DELETE: solo los impide la aplicación.
            migrationBuilder.Sql("DROP TRIGGER [mdm].[TR_AuditEntries_AppendOnly];");

            migrationBuilder.DropColumn(
                name: "CorrelationId",
                schema: "mdm",
                table: "AuditEntries");
        }
    }
}

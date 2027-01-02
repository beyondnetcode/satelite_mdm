using Microsoft.EntityFrameworkCore.Migrations;

namespace Mdm.Infrastructure.Migrations.SqlServer;

/// <summary>
/// Los nombres que el negocio confirmó para las unidades de negocio y los tipos de lugar de llenado (D-136): los de la carga inicial sin
/// «(propuesta)». Un nombre que alguien ya corrigió no se toca, y los códigos no cambian. La versión tampoco: todavía no es una edición de nadie, y
/// con ella se reconocen al revertir.
/// </summary>
internal static class ConfirmedNamesSeed
{
    private const string Proposal = " (propuesta)";

    private static readonly (string Table, string Code, string Name)[] Names =
    [
        ("BusinessUnits", "DEPOT", "Depósito"),
        ("BusinessUnits", "EMPTY_CONTAINERS", "Contenedores vacíos"),
        ("BusinessUnits", "TRANSPORT", "Transportes"),
        ("FillingSiteKinds", "FIELD", "Fundo"),
        ("FillingSiteKinds", "OTHER", "Otro"),
        ("FillingSiteKinds", "PACKING_PLANT", "Planta de empaque"),
        ("FillingSiteKinds", "WAREHOUSE", "Almacén"),
    ];

    /// <summary>La comparación es exacta: la columna no distingue mayúsculas, y quien las cambió también corrigió el nombre.</summary>
    public static void Apply(MigrationBuilder migrationBuilder)
    {
        foreach (var (table, code, name) in Names)
        {
            migrationBuilder.Sql(
                $"UPDATE [mdm].[{table}] SET [Name] = N'{name}' WHERE [Code] = '{code}' AND [Name] = N'{name}{Proposal}' COLLATE Latin1_General_100_BIN2;");
        }
    }

    /// <summary>Solo los que siguen como los dejó <see cref="Apply"/>: a partir de la versión 2 pudo escribirlos una persona.</summary>
    public static void Revert(MigrationBuilder migrationBuilder)
    {
        foreach (var (table, code, name) in Names)
        {
            migrationBuilder.Sql(
                $"UPDATE [mdm].[{table}] SET [Name] = N'{name}{Proposal}' WHERE [Code] = '{code}' AND [Name] = N'{name}' COLLATE Latin1_General_100_BIN2"
                + " AND [Version] = 1 AND [CreatedBy] = N'carga-inicial';");
        }
    }
}

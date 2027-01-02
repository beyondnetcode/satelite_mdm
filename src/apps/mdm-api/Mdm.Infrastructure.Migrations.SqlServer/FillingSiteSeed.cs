using Microsoft.EntityFrameworkCore.Migrations;

namespace Mdm.Infrastructure.Migrations.SqlServer;

/// <summary>
/// Carga inicial de los tipos de lugar de llenado (C-26, D-118), los del prototipo (<c>libs/mdm-mock</c>). Llevan «(propuesta)» porque el negocio
/// aún no los había confirmado; se la quita después <see cref="ConfirmedNamesSeed"/> (D-136). Esta carga ya se aplicó: no se edita. Sin ellos no se podría abrir ningún lugar: el catálogo es de solo lectura.
/// </summary>
internal static class FillingSiteSeed
{
    private static readonly DateTimeOffset LoadedAt = new(2027, 1, 1, 0, 0, 0, TimeSpan.Zero);

    private static readonly (string Code, string Name)[] Kinds =
    [
        ("FIELD", "Fundo (propuesta)"),
        ("OTHER", "Otro (propuesta)"),
        ("PACKING_PLANT", "Planta de empaque (propuesta)"),
        ("WAREHOUSE", "Almacén (propuesta)"),
    ];

    public static void Insert(MigrationBuilder migrationBuilder)
    {
        foreach (var (code, name) in Kinds)
        {
            migrationBuilder.InsertData(
                "FillingSiteKinds",
                ["Code", "Name", "IsActive", "Version", "CreatedBy", "CreatedAt", "AuditTimeSpan"],
                [code, name, true, 1L, "carga-inicial", LoadedAt, string.Empty],
                "mdm");
        }
    }
}

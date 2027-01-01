using Microsoft.EntityFrameworkCore.Migrations;

namespace Mdm.Infrastructure.Migrations.SqlServer;

/// <summary>
/// Carga inicial de las categorías de servicio (D-110). La inserta una sola vez la migración <c>CategoriasDeServicio</c>, con el mismo criterio
/// que <see cref="ReferenceSeed"/>. Son los valores del prototipo (<c>libs/mdm-mock</c>), sin auditoría: el contrato pide no inventarla.
/// </summary>
internal static class ServiceCategorySeed
{
    public static void Insert(MigrationBuilder migrationBuilder)
    {
        foreach (var (id, code, name, description, isActive) in Categories)
        {
            migrationBuilder.InsertData(
                "ServiceCategories",
                ["Id", "Code", "Name", "Description", "IsActive", "Version"],
                [Guid.Parse(id), code, name, description, isActive, 1L],
                "mdm");
        }
    }

    private static readonly (string Id, string Code, string Name, string? Description, bool IsActive)[] Categories =
    [
        ("0bf325f5-e033-5112-9fc4-ac9cbca93603", "TRANSPORT", "Transporte", null, true),
        ("9bd6183f-a146-5ca8-8888-6dcbc060eaec", "CUSTOMS", "Aduanas", null, true),
        ("e4fde03a-1f11-5970-aebb-beed4a4e484d", "PORT_TERMINAL", "Puerto y terminal", null, true),
        ("0893eae2-ab93-50f8-a4c9-7cb87ffd2ada", "WAREHOUSING", "Almacenaje", null, true),
        ("22719d79-3295-5a5f-8b2c-bb8606b1075f", "DOCUMENTATION", "Documentación", null, true),
        ("2c8a3ef2-507a-5b30-b6ce-30d472330efb", "AGENCY", "Agenciamiento", null, true),
        ("5b709ea0-6ddb-535d-8713-a0e9cb81c0f5", "OTHER", "Otros", null, true),
        ("e9e57428-5918-5844-af66-ea9b82bcb29d", "INSURANCE", "Seguros", "Desactivada: los seguros se contratan fuera del maestro.", false),
    ];
}

using Microsoft.EntityFrameworkCore.Migrations;

namespace Mdm.Infrastructure.Migrations.SqlServer;

/// <summary>Tipos de ubicación iniciales (ADR-MDM-003). Los inserta una sola vez la migración <c>Ubicaciones</c>.</summary>
internal static class LocationSeed
{
    private static readonly DateTimeOffset LoadedAt = new(2026, 12, 25, 0, 0, 0, TimeSpan.Zero);

    private static readonly (string Code, string Name)[] Types =
    [
        ("OFFICE", "Oficina"),
        ("WAREHOUSE", "Almacén"),
        ("PLANT", "Planta"),
        ("CONTAINER_YARD", "Patio de contenedores"),
        ("FUEL_STATION", "Estación de combustible"),
        ("SITE", "Otro sitio"),
    ];

    public static void Insert(MigrationBuilder migrationBuilder)
    {
        foreach (var (code, name) in Types)
        {
            migrationBuilder.InsertData(
                "LocationTypes",
                ["Code", "Name", "IsActive", "Version", "CreatedBy", "CreatedAt", "AuditTimeSpan"],
                [code, name, true, 1L, "carga-inicial", LoadedAt, string.Empty],
                "mdm");
        }
    }
}

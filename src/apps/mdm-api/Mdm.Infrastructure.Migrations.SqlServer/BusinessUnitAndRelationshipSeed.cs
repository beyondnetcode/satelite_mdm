using Microsoft.EntityFrameworkCore.Migrations;

namespace Mdm.Infrastructure.Migrations.SqlServer;

/// <summary>
/// Carga inicial de las unidades de negocio y de los tipos de relación (D-114). La inserta una sola vez la migración
/// <c>UnidadesDeNegocioYRelaciones</c>, con el mismo criterio que <see cref="ReferenceSeed"/>. Son los valores del prototipo
/// (<c>libs/mdm-mock</c>). Los nombres de las unidades llevan «(propuesta)» porque el negocio aún no los
/// había confirmado; se la quita después <see cref="ConfirmedNamesSeed"/> (D-136). Esta carga ya se aplicó: no se edita.
/// </summary>
internal static class BusinessUnitAndRelationshipSeed
{
    /// <summary>La migración lo nombra en su <c>Down</c> para reconocer una fila que alguien añadió.</summary>
    private const string Actor = "carga-inicial";

    private const string Schema = "mdm";
    private const byte From = 1;
    private const byte To = 2;

    private static readonly DateTimeOffset LoadedAt = new(2027, 1, 1, 0, 0, 0, TimeSpan.Zero);

    private static readonly string[] CommonColumns = ["Id", "Code", "Name", "IsActive", "Version", "CreatedBy", "CreatedAt", "AuditTimeSpan"];

    private static readonly (string Id, string Code, string Name, string Description)[] Units =
    [
        ("cea43d33-084a-57f5-934d-978d4c0e01b4", "DEPOT", "Depósito (propuesta)", "Depósito temporal y almacenamiento de carga."),
        ("b04aa273-366b-511c-8e4a-85387bc9ca1c", "EMPTY_CONTAINERS", "Contenedores vacíos (propuesta)", "Depósito, inspección y reparación de contenedores vacíos."),
        ("9d96315f-65a3-5a90-abbf-429147257d0b", "TRANSPORT", "Transportes (propuesta)", "Transporte terrestre de carga y contenedores."),
    ];

    private static readonly Kind[] Kinds =
    [
        new("e9d9b283-fef1-5e07-ae28-61c13122cece", "PARENT_OF", "Matriz de")
        {
            Labels = ("Matriz", "Filial"), FromRoles = ["INTERNAL_COMPANY"], ToRoles = ["INTERNAL_COMPANY"],
        },
        new("9a39c0bd-68aa-57ed-bd08-03bc8424ce98", "GROUP_MEMBER_OF", "Integra el grupo de")
        {
            Labels = ("Integrante", "Cabeza de grupo"), FromRoles = ["INTERNAL_COMPANY"], ToRoles = ["INTERNAL_COMPANY"],
        },
        new("bb2f91a0-7cae-567e-973f-99e5b2ea6b9d", "AGENT_OF", "Agente de")
        {
            Labels = ("Agente", "Representada"), FromRoles = ["CUSTOMS_BROKER", "FREIGHT_FORWARDER", "SHIPPING_AGENT"], IsFromRoleRequired = true,
        },
    ];

    public static void Insert(MigrationBuilder migrationBuilder)
    {
        foreach (var (id, code, name, description) in Units)
        {
            migrationBuilder.InsertData("BusinessUnits", [.. CommonColumns, "Description"], [.. Common(id, code, name), description], Schema);
        }

        foreach (var kind in Kinds)
        {
            migrationBuilder.InsertData(
                "RelationshipKinds",
                [.. CommonColumns, "FromLabel", "ToLabel", "FromRoleRequired", "ToRoleRequired"],
                [.. Common(kind.Id, kind.Code, kind.Name), kind.Labels.From, kind.Labels.To, kind.IsFromRoleRequired, false],
                Schema);
            foreach (var (end, role) in kind.FromRoles.Select(r => (From, r)).Concat(kind.ToRoles.Select(r => (To, r))))
            {
                migrationBuilder.InsertData("RelationshipKindRoleTypes", ["KindCode", "EndId", "RoleTypeCode"], [kind.Code, end, role], Schema);
            }
        }
    }

    private static object[] Common(string id, string code, string name) =>
        [Guid.Parse(id), code, name, true, 1L, Actor, LoadedAt, string.Empty];

    private sealed record Kind(string Id, string Code, string Name)
    {
        public required (string From, string To) Labels { get; init; }

        public string[] FromRoles { get; init; } = [];

        public string[] ToRoles { get; init; } = [];

        public bool IsFromRoleRequired { get; init; }
    }
}

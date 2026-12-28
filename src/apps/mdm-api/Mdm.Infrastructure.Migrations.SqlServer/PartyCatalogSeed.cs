using Microsoft.EntityFrameworkCore.Migrations;

namespace Mdm.Infrastructure.Migrations.SqlServer;

/// <summary>
/// Carga inicial de los catálogos de Party (D-074). La inserta una sola vez la migración <c>SociosDeNegocio</c>, con el mismo
/// criterio que <see cref="ReferenceSeed"/>. Son los valores del prototipo (<c>libs/mdm-mock</c>).
/// </summary>
internal static class PartyCatalogSeed
{
    private const string Schema = "mdm";
    private const string Actor = "carga-inicial";
    private const byte Standing = 1;
    private const byte Transactional = 2;

    private static readonly DateTimeOffset LoadedAt = new(2026, 12, 25, 0, 0, 0, TimeSpan.Zero);

    private static readonly string[] CommonColumns = ["Code", "Name", "IsActive", "Version", "CreatedBy", "CreatedAt", "AuditTimeSpan"];

    public static void Insert(MigrationBuilder migrationBuilder)
    {
        foreach (var s in Schemes)
        {
            Add(
                migrationBuilder,
                "IdentifierSchemes",
                new Item(s.Code, s.Name, s.IsActive),
                ["CountryCode", "IssuingAuthority", "Pattern", "MinLength", "MaxLength", "IsFiscal", "AllowsOrganization", "AllowsPerson"],
                [s.Country, s.Authority, s.Pattern, s.Min, s.Max, s.IsFiscal, s.Organization, s.Person]);
        }

        foreach (var r in RoleTypes)
        {
            Add(
                migrationBuilder,
                "PartyRoleTypes",
                new Item(r.Code, r.Name, true),
                ["Description", "UnEdifact3035Code", "AllowsOrganization", "AllowsPerson", "RequiresFiscalIdentifier", "NatureId", "AllowsBusinessUnits"],
                [r.Description, r.Edifact, true, r.Person, r.IsGroupCompany, r.Nature, r.IsGroupCompany]);
        }

        foreach (var (code, name, isSupported) in Kinds)
        {
            Add(migrationBuilder, "EstablishmentKinds", new Item(code, name, true), ["IsSupported"], [isSupported]);
        }

        foreach (var (scheme, name, values) in Classifications)
        {
            Add(migrationBuilder, "PartyClassificationSchemes", new Item(scheme, name, true), [], []);
            for (var i = 0; i < values.Length; i++)
            {
                migrationBuilder.InsertData(
                    "PartyClassificationValues",
                    ["SchemeCode", "Code", "Name", "IsActive", "Position"],
                    [scheme, values[i].Code, values[i].Name, true, (short)i],
                    Schema);
            }
        }
    }

#pragma warning disable S107 // Tabla, fila común y las columnas propias con sus valores.
    private static void Add(MigrationBuilder migrationBuilder, string table, Item item, string[] columns, object?[] values) =>
        migrationBuilder.InsertData(
            table,
            [.. CommonColumns, .. columns],
            [item.Code, item.Name, item.IsActive, 1L, Actor, LoadedAt, string.Empty, .. values],
            Schema);
#pragma warning restore S107

    private sealed record Item(string Code, string Name, bool IsActive);

    private sealed record Scheme(string Code, string Country, string Name)
    {
        public string? Authority { get; init; }

        public string? Pattern { get; init; }

        public byte Min { get; init; } = 1;

        public byte Max { get; init; } = 50;

        public bool IsFiscal { get; init; }

        public bool Organization { get; init; }

        public bool Person { get; init; }

        public bool IsActive { get; init; } = true;
    }

    private sealed record Role(string Code, string Name)
    {
        public string? Description { get; init; }

        public string? Edifact { get; init; }

        public bool Person { get; init; }

        public byte Nature { get; init; } = Standing;

        /// <summary>La empresa del grupo: exige identificador fiscal y admite unidades de negocio.</summary>
        public bool IsGroupCompany { get; init; }
    }

    private static readonly Scheme[] Schemes =
    [
        new("PE-RUC", "PE", "Registro Único de Contribuyentes") { Authority = "SUNAT", Pattern = "^[0-9]{11}$", Min = 11, Max = 11, IsFiscal = true, Organization = true, Person = true },
        new("PE-DNI", "PE", "Documento Nacional de Identidad") { Authority = "RENIEC", Pattern = "^[0-9]{8}$", Min = 8, Max = 8, Person = true },
        new("PE-PARTIDA", "PE", "Partida registral (SUNARP)") { Authority = "SUNARP", Pattern = "^[0-9]{8}$", Min = 8, Max = 8, Organization = true },
        new("CL-RUT", "CL", "Rol Único Tributario") { Authority = "SII", Pattern = "^[0-9]{7,8}[0-9K]$", Min = 8, Max = 9, IsFiscal = true, Organization = true, Person = true },
        new("EC-RUC", "EC", "Registro Único de Contribuyentes (Ecuador)") { Authority = "SRI", Pattern = "^[0-9]{13}$", Min = 13, Max = 13, IsFiscal = true, Organization = true, Person = true, IsActive = false },
        new("PE-CE", "PE", "CARNET DE EXTRANJERIA") { Person = true },
        new("PE-CDI", "PE", "CED. DIPLOMATICA DE IDENTIDAD") { Person = true },
    ];

    private static readonly Role[] RoleTypes =
    [
        new("CUSTOMER", "Cliente") { Description = "Compra servicios a una empresa del grupo.", Edifact = "BY", Person = true },
        new("SUPPLIER", "Proveedor") { Description = "Vende bienes o servicios a una empresa del grupo.", Edifact = "SU", Person = true },
        new("CARRIER", "Transportista") { Edifact = "CA" },
        new("CUSTOMS_BROKER", "Agente de aduanas") { Edifact = "CB" },
        new("SHIPPING_AGENT", "Agente marítimo") { Edifact = "AE" },
        new("INTERNAL_COMPANY", "Empresa del grupo") { Description = "Empresa de Organización; exige un identificador fiscal vigente.", IsGroupCompany = true },
        new("FREIGHT_FORWARDER", "Agente de carga internacional") { Description = "Organiza el transporte internacional de la carga por cuenta de otro.", Edifact = "FW" },
        new("CONSIGNEE", "Consignatario") { Description = "Recibe la carga en destino.", Edifact = "CN", Person = true, Nature = Transactional },
        new("CONSIGNOR", "Embarcador") { Description = "Entrega la carga para su transporte.", Edifact = "CZ", Person = true, Nature = Transactional },
        new("NOTIFY_PARTY", "Parte a notificar") { Description = "Recibe el aviso de llegada de la carga.", Edifact = "NI", Person = true, Nature = Transactional },
        new("EXPORTER", "Exportador") { Edifact = "EX", Person = true, Nature = Transactional },
        new("IMPORTER", "Importador") { Edifact = "IM", Person = true, Nature = Transactional },
        new("WAREHOUSE_KEEPER", "Depositario") { Description = "Custodia la mercancía en un almacén o depósito.", Edifact = "WH" },
        new("SHIPPING_LINE", "Línea naviera") { Description = "Naviera que opera el transporte marítimo de la carga." },
        new("PORT_INSTITUTION", "Institución portuaria") { Description = "Opera o administra un puerto o una instalación portuaria (operador de terminal, empresa o autoridad portuaria)." },
    ];

    private static readonly (string Code, string Name, bool IsSupported)[] Kinds =
    [
        ("HEAD_OFFICE", "Sede principal (en desuso)", false),
        ("BRANCH", "Sede", true),
        ("PLANT", "Planta", true),
        ("WAREHOUSE", "Almacén", false),
    ];

    private static readonly (string Scheme, string Name, (string Code, string Name)[] Values)[] Classifications =
    [
        ("LEGAL_FORM", "Forma jurídica",
        [
            ("PE-SA", "Sociedad anónima (S.A.)"),
            ("PE-SAC", "Sociedad anónima cerrada (S.A.C.)"),
            ("PE-SAA", "Sociedad anónima abierta (S.A.A.)"),
            ("PE-SRL", "Sociedad comercial de responsabilidad limitada (S.R.L.)"),
            ("PE-EIRL", "Empresa individual de responsabilidad limitada (E.I.R.L.)"),
            ("PE-SACS", "Sociedad por acciones cerrada simplificada (S.A.C.S.)"),
            ("OTHER", "Otra forma jurídica"),
        ]),
        ("INDUSTRY", "Sector (CIIU)",
        [
            ("A", "Agricultura, ganadería, silvicultura y pesca"),
            ("B", "Explotación de minas y canteras"),
            ("C", "Industrias manufactureras"),
            ("D", "Suministro de electricidad, gas, vapor y aire acondicionado"),
            ("E", "Suministro de agua, saneamiento y gestión de residuos"),
            ("F", "Construcción"),
            ("G", "Comercio al por mayor y al por menor"),
            ("H", "Transporte y almacenamiento"),
            ("I", "Alojamiento y servicios de comida"),
            ("J", "Información y comunicaciones"),
            ("K", "Actividades financieras y de seguros"),
            ("L", "Actividades inmobiliarias"),
            ("M", "Actividades profesionales, científicas y técnicas"),
            ("N", "Servicios administrativos y de apoyo"),
            ("O", "Administración pública y defensa"),
            ("P", "Enseñanza"),
            ("Q", "Salud y asistencia social"),
            ("R", "Actividades artísticas, de entretenimiento y recreativas"),
            ("S", "Otras actividades de servicios"),
            ("T", "Hogares como empleadores"),
            ("U", "Organizaciones extraterritoriales"),
        ]),
        ("PUBLIC_ENTITY", "Entidad pública",
        [
            ("NATIONAL", "Gobierno nacional"),
            ("REGIONAL", "Gobierno regional"),
            ("LOCAL", "Gobierno local"),
            ("STATE_OWNED", "Empresa del Estado"),
        ]),
    ];
}

using Microsoft.EntityFrameworkCore.Migrations;

namespace Mdm.Infrastructure.Migrations.SqlServer;

/// <summary>
/// Carga inicial de los catálogos tributarios del Perú y de los perfiles de datos adicionales (D-111). La inserta una sola vez la migración
/// <c>Servicios</c>, con el mismo criterio que <see cref="ServiceCategorySeed"/>: los valores del prototipo (<c>libs/mdm-mock</c>), sin auditoría.
///
/// <para><b>Fuentes</b> (G-682): catálogos 07 y 54 del Anexo VII de la RS 117-2017/SUNAT, con sus descripciones al pie de la letra. Todos entran
/// activos y marcados como sembrados: falta que el responsable los contraste. Del 12 % solo se siembra lo que la RS 071-2018/SUNAT fecha; ningún
/// otro código lleva tasa, porque su entrada en vigor no está citada. El código 027 no figura en ese anexo.</para>
/// </summary>
internal static class ServiceTaxCatalogSeed
{
    private const string Country = "PE";

    private static readonly string[] TaxColumns = ["Code", "CountryCode", "OfficialCode", "Name", "IsActive", "Seeded", "Version"];

    public static void Insert(MigrationBuilder migrationBuilder)
    {
        InsertTax(migrationBuilder, "TaxAffectationTypes", Affectations);
        InsertTax(migrationBuilder, "DetractionCodes", Detractions);
        foreach (var code in TwelvePercent)
        {
            migrationBuilder.InsertData(
                "DetractionRates", ["DetractionCode", "ValidFrom", "RatePercent"], [Prefixed(code), new DateOnly(2018, 4, 1), 12m], "mdm");
        }

        foreach (var (code, name, description, isActive) in Profiles)
        {
            migrationBuilder.InsertData(
                "AdditionalDataProfiles", ["Code", "Name", "Description", "IsActive", "Version"], [code, name, description, isActive, 1L], "mdm");
        }
    }

    private static void InsertTax(MigrationBuilder migrationBuilder, string table, (string Official, string Name)[] codes)
    {
        foreach (var (official, name) in codes)
        {
            migrationBuilder.InsertData(table, TaxColumns, [Prefixed(official), Country, official, name, true, true, 1L], "mdm");
        }
    }

    private static string Prefixed(string official) => $"{Country}-{official}";

    private static readonly (string Official, string Name)[] Affectations =
    [
        ("10", "Gravado - Operación Onerosa"),
        ("11", "Gravado – Retiro por premio"),
        ("12", "Gravado – Retiro por donación"),
        ("13", "Gravado – Retiro"),
        ("14", "Gravado – Retiro por publicidad"),
        ("15", "Gravado – Bonificaciones"),
        ("16", "Gravado – Retiro por entrega a trabajadores"),
        ("17", "Gravado – IVAP"),
        ("20", "Exonerado - Operación Onerosa"),
        ("21", "Exonerado – Transferencia Gratuita"),
        ("30", "Inafecto - Operación Onerosa"),
        ("31", "Inafecto – Retiro por Bonificación"),
        ("32", "Inafecto – Retiro"),
        ("33", "Inafecto – Retiro por Muestras Médicas"),
        ("34", "Inafecto - Retiro por Convenio Colectivo"),
        ("35", "Inafecto – Retiro por premio"),
        ("36", "Inafecto - Retiro por publicidad"),
        ("40", "Exportación"),
    ];

    private static readonly (string Official, string Name)[] Detractions =
    [
        ("012", "Intermediación laboral y tercerización"),
        ("019", "Arrendamiento de bienes muebles"),
        ("020", "Mantenimiento y reparación de bienes muebles"),
        ("021", "Movimiento de carga"),
        ("022", "Otros servicios empresariales"),
        ("024", "Comisión mercantil"),
        ("025", "Fabricación de bienes por encargo"),
        ("026", "Servicio de transporte de personas"),
        ("030", "Contratos de construcción"),
        ("037", "Demás servicios gravados con el IGV"),
        ("027", "Servicio de transporte de carga"),
        ("001", "Azúcar"),
        ("003", "Alcohol etílico"),
        ("004", "Recursos hidrobiológicos"),
        ("005", "Maíz amarillo duro"),
        ("006", "Algodón"),
        ("007", "Caña de azúcar"),
        ("008", "Madera"),
        ("009", "Arena y piedra."),
        ("010", "Residuos, subproductos, desechos, recortes y desperdicios"),
        ("011", "Bienes del inciso A) del Apéndice I de la Ley del IGV"),
        ("013", "Animales vivos"),
        ("014", "Carnes y despojos comestibles"),
        ("015", "Abonos, cueros y pieles de origen animal"),
        ("016", "Aceite de pescado"),
        ("017", "Harina, polvo y “pellets” de pescado, crustáceos, moluscos y demás invertebrados acuáticos"),
        ("018", "Embarcaciones pesqueras"),
        ("023", "Leche"),
        ("029", "Algodón en rama sin desmontar"),
        ("031", "Oro gravado con el IGV"),
        ("032", "Páprika y otros frutos de los géneros capsicum o pimienta"),
        ("033", "Espárragos"),
        ("034", "Minerales metálicos no auríferos"),
        ("035", "Bienes exonerados del IGV"),
        ("036", "Oro y demás minerales metálicos exonerados del IGV"),
        ("039", "Minerales no metálicos"),
        ("040", "Bien inmueble gravado con IGV"),
    ];

    /// <summary>Numerales 1, 3, 5 y 10 del Anexo 3: 12 % desde el 1 de abril de 2018.</summary>
    private static readonly string[] TwelvePercent = ["012", "020", "022", "037"];

    private static readonly (string Code, string Name, string Description, bool IsActive)[] Profiles =
    [
        ("TRANSPORT", "Transporte", "Origen, destino y vehículo.", true),
        ("CUSTOMS", "Despacho aduanero", "Número de declaración y régimen.", true),
        ("STORAGE", "Almacenaje", "Días y ubicación.", true),
        ("TERMINAL", "Terminal portuario", "Desactivado: lo cubre el perfil de almacenaje.", false),
    ];
}

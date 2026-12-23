using Microsoft.EntityFrameworkCore.Migrations;

namespace Mdm.Infrastructure.Migrations.SqlServer;

/// <summary>
/// Carga inicial de los datos de la plataforma (D-069). La inserta una sola vez la migración
/// <c>DatosDeReferenciaMultipais</c>: no es <c>HasData</c>, que en una migración posterior pisaría lo que alguien haya
/// cambiado. Son los mismos valores del prototipo (<c>libs/mdm-mock</c>): ISO 4217, ISO 3166-1, UN/ECE Rec. 20 y la
/// «Región» de SSM; el responsable de Geografía aún debe confirmar los de cada país (G-729).
/// </summary>
internal static class ReferenceSeed
{
    private const string Mdm = "mdm";
    private const string Geography = "mdm_geo";
    private const string Actor = "carga-inicial";
    private const byte Active = 1;

    private static readonly DateTimeOffset LoadedAt = new(2026, 12, 23, 0, 0, 0, TimeSpan.Zero);

    public static void Insert(MigrationBuilder migrationBuilder)
    {
        foreach (var (id, code, numeric, name, minorUnits, isActive) in Currencies)
        {
            migrationBuilder.InsertData(
                "Currencies",
                ["Id", "Code", "NumericCode", "Name", "MinorUnits", "IsActive", "Version", "CreatedBy", "CreatedAt", "AuditTimeSpan"],
                [Guid.Parse(id), code, numeric, name, minorUnits, isActive, 1L, Actor, LoadedAt, string.Empty],
                Geography);
        }

        foreach (var (id, alpha2, alpha3, numeric, name, englishName) in Countries)
        {
            migrationBuilder.InsertData(
                "Countries",
                ["Id", "Alpha2", "Alpha3", "NumericCode", "OfficialName", "EnglishName", "StatusId", "Version", "CreatedBy", "CreatedAt", "AuditTimeSpan"],
                [Guid.Parse(id), alpha2, alpha3, numeric, name, englishName, Active, 1L, Actor, LoadedAt, string.Empty],
                Geography);
        }

        foreach (var region in Regions)
        {
            InsertRegion(migrationBuilder, region);
        }

        foreach (var (id, code, name, unEce, sunat, isActive) in Units)
        {
            var (dimension, system, reference, factor) = Measures[code];
            migrationBuilder.InsertData(
                "UnitsOfMeasure",
                ["Id", "Code", "Name", "IsActive", "UnEce20Code", "SunatCode", "DimensionId", "MeasurementSystemId", "ReferenceUnEce20Code", "Factor", "Version"],
                [Guid.Parse(id), code, name, isActive, unEce, sunat, dimension, system, reference, factor, 1L],
                Mdm);
        }
    }

    private static void InsertRegion(MigrationBuilder migrationBuilder, Region region)
    {
        var countryId = Guid.Parse(Countries.Single(c => c.Alpha2 == region.Alpha2).Id);
        migrationBuilder.InsertData(
            "CountryRegions",
            ["CountryId", "FormatLocale", "MeasurementSystemId", "WeekStart", "ClockCycleId", "Version", "CreatedBy", "CreatedAt", "AuditTimeSpan"],
            [countryId, region.Locale, region.MeasurementSystem, region.WeekStart, region.ClockCycle, 1L, Actor, LoadedAt, string.Empty],
            Geography);
        for (var i = 0; i < region.CurrencyCodes.Length; i++)
        {
            migrationBuilder.InsertData(
                "CountryRegionCurrencies", ["CountryId", "CurrencyCode", "Position"], [countryId, region.CurrencyCodes[i], (byte)i], Geography);
        }

        for (var i = 0; i < region.TimeZones.Length; i++)
        {
            migrationBuilder.InsertData(
                "CountryRegionTimeZones", ["CountryId", "TimeZone", "Position"], [countryId, region.TimeZones[i], (byte)i], Geography);
        }
    }

    /// <summary>ISO 4217: código, número, nombre, decimales y si se ofrece.</summary>
    private static readonly (string Id, string Code, string Numeric, string Name, byte MinorUnits, bool IsActive)[] Currencies =
    [
        ("2d4c9a2d-c60c-5ca5-a054-cc2c7f690100", "ARS", "032", "Peso argentino", 2, true),
        ("5802bf52-b5a1-570c-9a2f-547d3fc11458", "BOB", "068", "Boliviano", 2, true),
        ("4d803cd5-f24f-5993-b269-c73942f4a9cc", "BRL", "986", "Real brasileño", 2, true),
        ("b35a363a-aaeb-562d-948b-8dcfe6afd2eb", "CLP", "152", "Peso chileno", 0, true),
        ("4c1c46d3-e5ec-53de-b3c8-0d7a11521dfc", "CNY", "156", "Yuan", 2, true),
        ("e19e57a9-d30a-5ca5-9d0f-5e171272a107", "COP", "170", "Peso colombiano", 2, true),
        ("7eaaaea3-cd7f-5682-8409-236d6e29670d", "EUR", "978", "Euro", 2, true),
        ("99f0d0b3-e742-5aa3-8ae8-0b2811a85d9e", "JPY", "392", "Yen", 0, true),
        ("bc82383a-186f-5b34-93b9-444240f117d7", "MXN", "484", "Peso mexicano", 2, true),
        ("3f09e7b1-a982-5001-87a6-f9a483598d6f", "PAB", "590", "Balboa", 2, false),
        ("6f4d9d41-a8a6-56cd-bad7-b7474de09ce5", "PEN", "604", "Sol", 2, true),
        ("db0ea86d-517d-54f9-96a1-8f1db6c595d3", "PYG", "600", "Guaraní", 0, true),
        ("e1fb5d07-c5f2-5247-88f8-82da5ed18c6b", "USD", "840", "Dólar estadounidense", 2, true),
        ("6a0062bc-8ea3-5b42-9264-66970dc13fd3", "UYU", "858", "Peso uruguayo", 2, true),
    ];

    /// <summary>ISO 3166-1: alfa-2, alfa-3, número y nombres.</summary>
    private static readonly (string Id, string Alpha2, string Alpha3, string Numeric, string Name, string EnglishName)[] Countries =
    [
        ("b6f61a36-f14d-54df-9467-38f1e99fe5f7", "AR", "ARG", "032", "Argentina", "Argentina"),
        ("284b50df-c1c6-5cb7-9134-d1016fdd8b17", "BO", "BOL", "068", "Bolivia", "Bolivia"),
        ("7486b4e6-182e-52e2-8205-f55edfcf2b0e", "BR", "BRA", "076", "Brasil", "Brazil"),
        ("9cc4c9e6-a8da-5bd5-8fdb-cb704f7bcb33", "CL", "CHL", "152", "Chile", "Chile"),
        ("16e0d32d-4255-520a-9804-c0d9bfdb5731", "CN", "CHN", "156", "China", "China"),
        ("908a1c01-b87b-54be-aed4-96da6b340bd7", "CO", "COL", "170", "Colombia", "Colombia"),
        ("23ca55aa-a2ce-5446-b2ae-2dce017eada3", "EC", "ECU", "218", "Ecuador", "Ecuador"),
        ("2f81534a-cf1a-5b8f-9a09-91e7f8813571", "PE", "PER", "604", "Perú", "Peru"),
        ("198aeb50-965f-55f4-9a10-2c05c90d1601", "US", "USA", "840", "Estados Unidos", "United States"),
    ];

    /// <summary>La primera moneda y la primera zona son las principales. Medidas: 1 métrico, 2 imperial. Reloj: 1 de 24 horas, 2 de 12.</summary>
    private static readonly Region[] Regions =
    [
        new("AR", "es-AR", 1, 1, 1, ["ARS", "USD"], ["America/Argentina/Buenos_Aires", "America/Argentina/Cordoba", "America/Argentina/Mendoza", "America/Argentina/Salta", "America/Argentina/Ushuaia"]),
        new("BO", "es-BO", 1, 1, 1, ["BOB", "USD"], ["America/La_Paz"]),
        new("BR", "pt-BR", 1, 7, 1, ["BRL", "USD"], ["America/Sao_Paulo", "America/Manaus", "America/Fortaleza", "America/Recife", "America/Belem", "America/Cuiaba", "America/Porto_Velho", "America/Rio_Branco", "America/Noronha"]),
        new("CL", "es-CL", 1, 1, 1, ["CLP", "USD"], ["America/Santiago", "America/Punta_Arenas", "Pacific/Easter"]),
        new("CN", "zh-CN", 1, 1, 1, ["CNY", "USD"], ["Asia/Shanghai"]),
        new("CO", "es-CO", 1, 7, 1, ["COP", "USD"], ["America/Bogota"]),
        new("EC", "es-EC", 1, 1, 1, ["USD"], ["America/Guayaquil", "Pacific/Galapagos"]),
        new("PE", "es-PE", 1, 1, 1, ["PEN", "USD"], ["America/Lima"]),
        new("US", "en-US", 2, 7, 2, ["USD"], ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"]),
    ];

    /// <summary>Código, nombre, UN/ECE Rec. 20 y catálogo 03 de SUNAT (nulo: no verificado) y si se ofrece.</summary>
    private static readonly (string Id, string Code, string Name, string? UnEce, string? Sunat, bool IsActive)[] Units =
    [
        ("5a94b4fc-6320-5fd9-919a-b9c459bf49f1", "CONTAINER", "Contenedor", null, null, true),
        ("c6a6886f-894f-5e51-a136-3afed51641c1", "CUBIC_FOOT", "Pie cúbico", "FTQ", null, true),
        ("64709437-e8ad-5cf9-8f87-26ab1efdc70b", "CUBIC_METER", "Metro cúbico", "MTQ", "MTQ", true),
        ("239c86c7-5e45-55e4-8785-ab9dce98051a", "DAY", "Día", "DAY", "DAY", true),
        ("24ed58fd-e913-5008-88b1-64bcefdedeaa", "HOUR", "Hora", "HUR", "HUR", true),
        ("21bf9bb0-87e9-514b-bb12-89d2e8f4a561", "KILOMETER", "Kilómetro", "KMT", null, true),
        ("20ec3ab8-0375-5c73-b37e-f9094c3f2747", "MILE", "Milla", "SMI", null, true),
        ("101519c5-df9d-503f-b808-e756ea544742", "PALLET", "Paleta", "PX", "PX", false),
        ("8176789b-64b3-5273-80ce-a6ed177c30ae", "POUND", "Libra", "LBR", null, true),
        ("216c70b9-5af2-59e2-9023-363969647419", "SERVICE", "Servicio", "E48", "ZZ", true),
        ("c80cc9a0-43aa-5a0d-8edf-3f665bf3d33e", "TONNE", "Tonelada", "TNE", "TNE", true),
        ("d8941282-8497-50bc-b316-b7032d6cc9e7", "TRIP", "Viaje", "E54", "E54", true),
    ];

    /// <summary>
    /// Magnitud (1 masa, 2 volumen, 3 longitud, 4 tiempo, 5 conteo), sistema (1 métrico, 2 imperial) y equivalencia con la
    /// unidad de referencia. Los factores imperiales son exactos por definición (libra y yarda internacionales de 1959).
    /// </summary>
    private static readonly Dictionary<string, (byte Dimension, byte? System, string? Reference, decimal? Factor)> Measures = new(StringComparer.Ordinal)
    {
        ["CONTAINER"] = (5, null, null, null),
        ["CUBIC_FOOT"] = (2, 2, "MTQ", 0.028316846592m),
        ["CUBIC_METER"] = (2, 1, "MTQ", 1m),
        ["DAY"] = (4, null, "SEC", 86400m),
        ["HOUR"] = (4, null, "SEC", 3600m),
        ["KILOMETER"] = (3, 1, "MTR", 1000m),
        ["MILE"] = (3, 2, "MTR", 1609.344m),
        ["PALLET"] = (5, null, null, null),
        ["POUND"] = (1, 2, "KGM", 0.45359237m),
        ["SERVICE"] = (5, null, null, null),
        ["TONNE"] = (1, 1, "KGM", 1000m),
        ["TRIP"] = (5, null, null, null),
    };

    private sealed record Region(
        string Alpha2, string Locale, byte MeasurementSystem, byte WeekStart, byte ClockCycle, string[] CurrencyCodes, string[] TimeZones);
}

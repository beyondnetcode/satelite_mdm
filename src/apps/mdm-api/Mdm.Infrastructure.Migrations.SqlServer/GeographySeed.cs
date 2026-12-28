using System.Security.Cryptography;
using System.Text;
using Mdm.Domain.Geography;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Mdm.Infrastructure.Migrations.SqlServer;

/// <summary>
/// Carga inicial de lugares (D-075): los nueve países, y las divisiones completas del Perú (UBIGEO del INEI) y de Chile (CUT). La
/// inserta una sola vez la migración <c>LugaresDeGeografia</c>. Cada país se describe con su escalera y su archivo: añadir otro
/// es añadir una <see cref="Division"/>, no código. Lo que la fuente no dice, como desde cuándo existe un lugar, queda nulo.
/// </summary>
internal static class GeographySeed
{
    private const string Schema = "mdm_geo";
    private const string Actor = "carga-inicial";
    private const byte Active = 1;
    private const byte InternalOnly = 1;

    private static readonly DateTimeOffset LoadedAt = new(2026, 12, 25, 0, 0, 0, TimeSpan.Zero);

    private static readonly string[] Audit = ["CreatedBy", "CreatedAt", "AuditTimeSpan"];

    private static readonly Source Iso = new("ISO", "International Organization for Standardization", "Redistribución sin confirmar", "https://www.iso.org/iso-3166-country-codes.html");
    private static readonly Source Inei = new("INEI", "Instituto Nacional de Estadística e Informática", "Redistribución sin confirmar", "https://www.datosabiertos.gob.pe");
    private static readonly Source MininteriorCl = new(
        "MININTERIOR_CL", "Ministerio del Interior y Seguridad Pública de Chile", "Redistribución sin confirmar", "https://www.bcn.cl/leychile/navegar?idNorma=1123248");

    private static readonly Source Unece = new(
        UnLocode.Source, "Comisión Económica de las Naciones Unidas para Europa", "Redistribución sin confirmar", "https://unlocode.unece.org/terms");

    private static readonly Source Amazon = new("AMAZON_LOCATION", "Amazon Web Services", "AWS Service Terms, §82", "https://aws.amazon.com/service-terms/");

    private static readonly Source Own = new("ORG", "Organización S.A.", "Dato propio, sin decidir su redistribución", null);

    private static readonly Scheme IsoAlpha2 = new("ISO-3166-1-A2", "País, dos letras", Iso, null, "^[A-Z]{2}$", 2);
    private static readonly Scheme IsoAlpha3 = new("ISO-3166-1-A3", "País, tres letras", Iso, null, "^[A-Z]{3}$", 3) { IsCanonical = false };
    private static readonly Scheme IsoNumeric = new("ISO-3166-1-N", "País, numérico", Iso, null, "^[0-9]{3}$", 3) { IsCanonical = false };
    private static readonly Scheme Ubigeo = new("UBIGEO-INEI", "Ubigeo INEI", Inei, "PE", "^[0-9]{2}([0-9]{2}){0,2}$", 6);
    private static readonly Scheme Cut = new("CUT-CL", "Código Único Territorial", MininteriorCl, "CL", "^[0-9]{2}([0-9]([0-9]{2})?)?$", 5);

    /// <summary>El largo del código dice el nivel y sus primeros dígitos son el código del padre: 2-4-6 en el Perú, 2-3-5 en Chile.</summary>
    private static readonly Division[] Divisions =
    [
        new("PE", Ubigeo, "ubigeo-inei.tsv", "2025-12-17", "^[0-9]{5}$", [(2, "Departamento"), (4, "Provincia"), (6, "Distrito")]),
        new("CL", Cut, "cut-cl.tsv", "Decreto 1115 de 2018", "^[0-9]{7}$", [(2, "Región"), (3, "Provincia"), (5, "Comuna")]),
    ];

    private static readonly Dictionary<string, Guid> CountryIds = ReferenceSeed.Countries.ToDictionary(c => c.Alpha2, c => Guid.Parse(c.Id), StringComparer.Ordinal);

    /// <summary>Va después de crear las tablas y antes de <c>FK_Countries_Id</c>, que exige que cada país ya sea un lugar.</summary>
    public static void Insert(MigrationBuilder migrationBuilder)
    {
        var places = new List<Place>();
        places.AddRange(ReferenceSeed.Countries.Select(c => new Place(CountryIds[c.Alpha2], null, c.Alpha2, 0, c.Name) { Path = c.Alpha2 }));
        foreach (var division in Divisions)
        {
            places.AddRange(Read(division));
        }

        InsertSources(migrationBuilder);
        Insert(migrationBuilder, "GeoPlaces",
            ["Id", "TypeId", "CountryPlaceId", "ParentId", "LevelOrder", "PathSegment", "Path", "Depth", "OfficialName", "NormalizedName", "StatusId", "Version"],
            places.Select(p => new object?[]
            {
                p.Id, (byte)(p.Level == 0 ? 1 : 2), CountryIds[p.Alpha2], p.ParentId, p.Level, p.Path[(p.Path.LastIndexOf('/') + 1)..], p.Path, p.Level, p.Name,
                GeographyText.NormalizeName(p.Name), Active, 1L,
            }));
        InsertSchemes(migrationBuilder);
        InsertNamesAndCodes(migrationBuilder, places);
        InsertLevels(migrationBuilder);

        // La ficha del país pasa a traer códigos y escalera: sube su versión, y con ella su ETag, para que nadie conserve la anterior.
        migrationBuilder.Sql("UPDATE [mdm_geo].[Countries] SET [Version] = [Version] + 1;");
    }

    /// <summary>
    /// Formato de dirección del Perú y de Chile. El orden de las líneas es el de los metadatos públicos de <c>libaddressinput</c>
    /// (<c>PE</c>: localidad y código postal; <c>CL</c>: código postal y localidad), consultados el 2026-12-25; ningún operador postal lo confirmó
    /// (G-746). El código postal no se exige en ninguno. Lo inserta la migración <c>DireccionNeutral</c>.
    /// </summary>
    public static void InsertAddressFormats(MigrationBuilder migrationBuilder)
    {
        (string Alpha2, (AddressField Field, byte Line, byte Position, string Label, bool Required)[] Fields)[] formats =
        [
            ("PE",
            [
                (AddressField.Line1, 1, 1, "Dirección", true), (AddressField.Line2, 2, 1, "Complemento", false),
                (AddressField.Locality, 3, 1, "Distrito", true), (AddressField.PostalCode, 3, 2, "Código postal", false),
                (AddressField.AdministrativeArea, 4, 1, "Provincia y departamento", false),
            ]),
            ("CL",
            [
                (AddressField.Line1, 1, 1, "Dirección", true), (AddressField.Line2, 2, 1, "Complemento", false),
                (AddressField.PostalCode, 3, 1, "Código postal", false), (AddressField.Locality, 3, 2, "Comuna", true),
                (AddressField.AdministrativeArea, 4, 1, "Provincia y región", false),
            ]),
        ];
        Insert(migrationBuilder, "AddressFormats", ["CountryId", "Version"], formats.Select(f => new object?[] { CountryIds[f.Alpha2], 1L }));
        var rows = formats.SelectMany(f => f.Fields.Select(x => new object?[] { CountryIds[f.Alpha2], (byte)x.Field.Id, x.Line, x.Position, x.Label, x.Required })).ToArray();
        foreach (var row in rows)
        {
            migrationBuilder.InsertData("AddressFormatFields", ["CountryId", "FieldId", "LineNumber", "Position", "Label", "IsRequired"], row, Schema);
        }
    }

    /// <summary>
    /// La fuente y el esquema de los lugares de comercio, sin ningún lugar: llegan por importación, con revisión. Sus condiciones de uso no
    /// están confirmadas, así que queda como dato interno (G-626). Lo inserta la migración <c>PuertosImportacionesYEventos</c>.
    /// </summary>
    public static void InsertTradeCatalog(MigrationBuilder migrationBuilder)
    {
        Insert(
            migrationBuilder, "SourceLicenses", ["Id", "Code", "Authority", "LicenseName", "LicenseUrl", "RedistributionId", "Version"],
            [[Unece.Id, Unece.Code, Unece.Authority, Unece.LicenseName, Unece.Url, InternalOnly, 1L]]);
        Insert(
            migrationBuilder, "CodeSchemes",
            ["Id", "Code", "Name", "Authority", "CountryPlaceId", "AppliesToCountry", "AppliesToAdministrativeDivision", "AppliesToLocality", "AppliesToTradeLocation",
                "ValuePattern", "MaxLength", "PrefixRuleId", "IsCanonical", "DefaultSourceLicenseId", "IsActive", "Version"],
            [[IdOf($"scheme:{UnLocode.Scheme}"), UnLocode.Scheme, "Puertos y lugares de comercio", Unece.Authority, null, false, false, false, true,
                "^[A-Z]{2}[A-Z2-9]{3}$", (byte)5, (byte)CodePrefixRule.CountryAlpha2.Id, true, Unece.Id, true, 1L]]);
    }

    /// <summary>
    /// La fuente de los puntos geocodificados. Es la única con derecho a conservar comprobado: condiciones de servicio de AWS §82.4.a.ii, leídas el
    /// 2026-12-26 (ADR-MDM-004). Su dato se usa dentro de la suite. La inserta la migración <c>Geocodificacion</c>.
    /// </summary>
    public static void InsertGeocoder(MigrationBuilder migrationBuilder) => Insert(
        migrationBuilder, "SourceLicenses",
        ["Id", "Code", "Authority", "LicenseName", "LicenseUrl", "AttributionText", "RedistributionId", "ConfirmedOn", "EvidenceRef", "PermitsStorage", "Version"],
        [[Amazon.Id, Amazon.Code, Amazon.Authority, Amazon.LicenseName, Amazon.Url,
            "Datos de Amazon Location Service y sus fuentes: https://docs.aws.amazon.com/location/latest/developerguide/data-attribution.html",
            InternalOnly, new DateOnly(2026, 12, 26), "ADR-MDM-004; https://aws.amazon.com/service-terms/ §82.4.a.ii", true, 1L]]);

    /// <summary>La fuente de lo que escribe una persona en MDM (D-079): un nombre corregido o un código que fija una norma.</summary>
    public static void InsertOwnSource(MigrationBuilder migrationBuilder) => Insert(
        migrationBuilder, "SourceLicenses", ["Id", "Code", "Authority", "LicenseName", "LicenseUrl", "RedistributionId", "Version"],
        [[Own.Id, Own.Code, Own.Authority, Own.LicenseName, Own.Url, InternalOnly, 1L]]);

    private static void InsertSources(MigrationBuilder migrationBuilder) => Insert(
        migrationBuilder, "SourceLicenses", ["Id", "Code", "Authority", "LicenseName", "LicenseUrl", "RedistributionId", "Version"],
        new[] { Iso, Inei, MininteriorCl }.Select(s => new object?[] { s.Id, s.Code, s.Authority, s.LicenseName, s.Url, InternalOnly, 1L }));

    private static void InsertSchemes(MigrationBuilder migrationBuilder) => Insert(
        migrationBuilder, "CodeSchemes",
        ["Id", "Code", "Name", "Authority", "CountryPlaceId", "AppliesToCountry", "AppliesToAdministrativeDivision", "AppliesToLocality", "AppliesToTradeLocation",
            "ValuePattern", "MaxLength", "PrefixRuleId", "IsCanonical", "DefaultSourceLicenseId", "IsActive", "Version"],
        new[] { IsoAlpha2, IsoAlpha3, IsoNumeric, Ubigeo, Cut }.Select(s => new object?[]
        {
            s.Id, s.Code, s.Name, s.Source.Authority, s.Alpha2 is null ? null : CountryIds[s.Alpha2], s.Alpha2 is null, s.Alpha2 is not null, false, false,
            s.Pattern, s.MaxLength, (byte)(s.Alpha2 is null ? CodePrefixRule.None : CodePrefixRule.ParentValue).Id, s.IsCanonical, s.Source.Id, true, 1L,
        }));

    private static void InsertNamesAndCodes(MigrationBuilder migrationBuilder, List<Place> places)
    {
        var divisions = Divisions.ToDictionary(d => d.Alpha2, StringComparer.Ordinal);
        var names = places.Select(p => (Place: p, p.Name, Language: "es", Kind: PlaceNameKind.Official, Division: p.Level == 0 ? null : divisions[p.Alpha2]))
            .Concat(ReferenceSeed.Countries
                .Where(c => GeographyText.NormalizeName(c.Name) != GeographyText.NormalizeName(c.EnglishName))
                .Select(c => (Place: places.Find(p => p.Path == c.Alpha2)!, Name: c.EnglishName, Language: "en", Kind: PlaceNameKind.Alternative, Division: (Division?)null)));
        Insert(migrationBuilder, "GeoPlaceNames",
            ["Id", "GeoPlaceId", "Name", "NormalizedName", "LanguageCode", "KindId", "IsPreferred", "SourceLicenseId", "SourceVersion"],
            names.Select(n => new object?[]
            {
                IdOf($"name:{n.Place.Path}:{n.Language}"), n.Place.Id, n.Name, GeographyText.NormalizeName(n.Name), n.Language, (byte)n.Kind.Id,
                n.Kind == PlaceNameKind.Official, (n.Division?.Scheme.Source ?? Iso).Id, n.Division?.SourceVersion,
            }));

        var codes = ReferenceSeed.Countries
            .SelectMany(c => new[] { (IsoAlpha2, c.Alpha2), (IsoAlpha3, c.Alpha3), (IsoNumeric, c.Numeric) }.Select(x => (PlaceId: CountryIds[c.Alpha2], Scheme: x.Item1, Value: x.Item2, Version: (string?)null)))
            .Concat(places.Where(p => p.Level > 0).Select(p => (PlaceId: p.Id, divisions[p.Alpha2].Scheme, Value: p.Path[(p.Path.LastIndexOf('/') + 1)..], Version: (string?)divisions[p.Alpha2].SourceVersion)));
        Insert(migrationBuilder, "OfficialCodes",
            ["Id", "GeoPlaceId", "SchemeId", "Value", "SourceLicenseId", "SourceVersion"],
            codes.Select(c => new object?[] { IdOf($"code:{c.Scheme.Code}:{c.Value}"), c.PlaceId, c.Scheme.Id, c.Value, c.Scheme.Source.Id, c.Version }));
    }

    private static void InsertLevels(MigrationBuilder migrationBuilder)
    {
        Insert(migrationBuilder, "CountryTerritorialSchemas", ["CountryId", "UsesPostalCode", "PostalCodePattern", "Version"],
            Divisions.Select(d => new object?[] { CountryIds[d.Alpha2], true, d.PostalPattern, 1L }));
        Insert(migrationBuilder, "CountryTerritorialLevels",
            ["Id", "CountryId", "LevelOrder", "CanonicalLabel", "LocalLabel", "CanonicalSchemeId", "IsAddressLevel"],
            Divisions.SelectMany(d => d.Levels.Select((level, i) => new object?[]
            {
                IdOf($"level:{d.Alpha2}:{i + 1}"), CountryIds[d.Alpha2], (byte)(i + 1), $"ADM{i + 1}", level.Label, d.Scheme.Id, i == d.Levels.Length - 1,
            })));
    }

    /// <summary>Los lugares del archivo, que viene ordenado por nivel: el padre de cada uno ya está leído.</summary>
    private static List<Place> Read(Division division)
    {
        using var reader = new StreamReader(
            typeof(GeographySeed).Assembly.GetManifestResourceStream(division.File) ?? throw new InvalidOperationException($"Falta el recurso {division.File}."), Encoding.UTF8);
        var byCode = new Dictionary<string, Place>(StringComparer.Ordinal)
        {
            [string.Empty] = new(CountryIds[division.Alpha2], null, division.Alpha2, 0, string.Empty) { Path = division.Alpha2 },
        };
        var places = new List<Place>();
        while (reader.ReadLine() is { } line)
        {
            if (line.StartsWith('#'))
            {
                continue;
            }

            var (code, name) = line.Split('\t') is [var first, var second] ? (first, second) : throw new InvalidOperationException($"Línea ilegible en {division.File}: {line}");
            var level = Array.FindIndex(division.Levels, l => l.Length == code.Length);
            var parent = byCode[level == 0 ? string.Empty : code[..division.Levels[level - 1].Length]];
            var path = $"{parent.Path}/{code}";
            var place = new Place(IdOf($"place:{path}"), parent.Id, division.Alpha2, (byte)(level + 1), name) { Path = path };
            byCode.Add(code, place);
            places.Add(place);
        }

        return places;
    }

#pragma warning disable S107 // Tabla, columnas y filas, sobre el constructor de la migración.
    private static void Insert(MigrationBuilder migrationBuilder, string table, string[] columns, IEnumerable<object?[]> rows)
#pragma warning restore S107
    {
        object?[] audit = [Actor, LoadedAt, string.Empty];
        var all = rows.Select(r => (object?[])[.. r, .. audit]).ToArray();
        var values = new object?[all.Length, columns.Length + Audit.Length];
        for (var i = 0; i < all.Length; i++)
        {
            for (var j = 0; j < all[i].Length; j++)
            {
                values[i, j] = all[i][j];
            }
        }

        migrationBuilder.InsertData(table, [.. columns, .. Audit], values, Schema);
    }

    /// <summary>El mismo dato da siempre el mismo identificador, en toda base: UUID de versión 8 a partir de SHA-256.</summary>
    private static Guid IdOf(string key)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes("mdm_geo/" + key))[..16];
        bytes[6] = (byte)((bytes[6] & 0x0F) | 0x80);
        bytes[8] = (byte)((bytes[8] & 0x3F) | 0x80);
        return new Guid(bytes, bigEndian: true);
    }

    private sealed record Source(string Code, string Authority, string LicenseName, string? Url)
    {
        public Guid Id => IdOf($"source:{Code}");
    }

    private sealed record Scheme(string Code, string Name, Source Source, string? Alpha2, string Pattern, byte MaxLength)
    {
        public bool IsCanonical { get; init; } = true;

        public Guid Id => IdOf($"scheme:{Code}");
    }

    private sealed record Division(string Alpha2, Scheme Scheme, string File, string SourceVersion, string PostalPattern, (int Length, string Label)[] Levels);

    private sealed record Place(Guid Id, Guid? ParentId, string Alpha2, byte Level, string Name)
    {
        public required string Path { get; init; }
    }
}

namespace Mdm.Application.Geography.Imports;

using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using Mdm.Domain.Geography;

/// <summary>Un lugar tal como lo publica UNECE. <c>Functions</c> son sus caracteres, ordenados y sin guiones: «134».</summary>
public sealed record PublishedPort(string Code, string Name, string Functions, string Status)
{
    /// <summary>El nombre sin diacríticos de UNECE, solo si al buscarlo no equivale al nombre.</summary>
    public string? PlainName { get; init; }

    public DateOnly? StatusDate { get; init; }

    public string? Iata { get; init; }

    public decimal? Latitude { get; init; }

    public decimal? Longitude { get; init; }

    public string CountryCode => Code[..2];
}

/// <summary>Una línea del archivo: el lugar que trae o por qué no se puede cargar.</summary>
public sealed record UnLocodeLine(int Number, string? Code, PublishedPort? Port, string? Error)
{
    /// <summary>El estado, vacío si no trae, de un lugar bien escrito que MDM aún no puede guardar (G-760).</summary>
    public string? HeldStatus { get; init; }

    /// <summary>¿Está bien escrita, se pueda guardar o no?</summary>
    public bool IsReadable => Port is not null || HeldStatus is not null;
}

/// <summary>El archivo leído, o por qué no se puede leer ninguno de sus lugares.</summary>
public sealed record UnLocodeContent(IReadOnlyList<UnLocodeLine> Lines, string? Failure = null);

/// <summary>
/// Lector de la publicación UN/LOCODE (<c>UNLOCODE_CSV</c>): un CSV con las columnas Change, Country, Location, Name, NameWoDiacritics,
/// Subdivision, Status, Function, Date, IATA, Coordinates y Remarks, con o sin cabecera, o el zip que reparte sus partes. Las líneas se
/// numeran seguidas a través de las partes. Es puro: no conoce la base ni la red.
/// </summary>
public static partial class UnLocodeFile
{
    private const int Columns = 11;
    private const int MaxNameLength = 200;
    private const int MaxParts = 20;
    private const long MaxExpandedBytes = 200L * 1024 * 1024;

    private const string NoRows = "El archivo no tiene ninguna línea con las columnas del CSV de UN/LOCODE.";
    private const string BadZip = "El zip está dañado o no trae ningún CSV de UN/LOCODE.";
    private const string TooBig = "El zip ocupa demasiado al descomprimirlo.";

    [GeneratedRegex("^[A-Z]{2}[A-Z2-9]{3}$", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex CodePattern();

    [GeneratedRegex("^(?<latD>[0-9]{2})(?<latM>[0-5][0-9])(?<latH>[NS]) (?<lonD>[0-9]{3})(?<lonM>[0-5][0-9])(?<lonH>[EW])$", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex CoordinatesPattern();

    [GeneratedRegex("^[A-Z]{3}$", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex IataPattern();

    public static UnLocodeContent Read(byte[] content)
    {
        ArgumentNullException.ThrowIfNull(content);
        List<string> parts;
        try
        {
            parts = IsZip(content) ? ExpandZip(content) : [Decode(content)];
        }
        catch (InvalidDataException ex)
        {
            return new UnLocodeContent([], ex.Message == TooBig ? TooBig : BadZip);
        }

        var lines = new List<UnLocodeLine>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var offset = 0;
        foreach (var part in parts)
        {
            foreach (var (number, fields) in CsvText.Read(part))
            {
                if (ToLine(offset + number, fields) is { } line)
                {
                    lines.Add(line.Code is null || seen.Add(line.Code) ? line : line with { Port = null, HeldStatus = null, Error = "El código está repetido en el archivo." });
                }
            }

            offset += part.Count(c => c == '\n') + (part.EndsWith('\n') ? 0 : 1);
        }

        if (lines.Exists(l => l.IsReadable))
        {
            return new UnLocodeContent(lines);
        }

        return new UnLocodeContent([], parts.Count == 0 ? BadZip : NoRows);
    }

    private static bool IsZip(byte[] content) => content is [(byte)'P', (byte)'K', 3, 4, ..];

    private static List<string> ExpandZip(byte[] content)
    {
        using var zip = new ZipArchive(new MemoryStream(content), ZipArchiveMode.Read);
        var csv = zip.Entries.Where(e => e.Name.EndsWith(".csv", StringComparison.OrdinalIgnoreCase)).ToList();

        // UNECE reparte los lugares en varios «CodeListPart» y añade otro CSV con las subdivisiones, que no son lugares.
        var parts = csv.Where(e => e.Name.Contains("CodeList", StringComparison.OrdinalIgnoreCase)).ToList();
        var chosen = (parts.Count > 0 ? parts : csv).OrderBy(e => e.Name, StringComparer.OrdinalIgnoreCase).Take(MaxParts);
        var texts = new List<string>();
        var remaining = MaxExpandedBytes;
        foreach (var entry in chosen)
        {
            var bytes = ReadUpTo(entry, remaining);
            remaining -= bytes.Length;
            texts.Add(Decode(bytes));
        }

        return texts;
    }

    /// <summary>Se cuenta lo que sale, no lo que el zip dice que ocupa.</summary>
    private static byte[] ReadUpTo(ZipArchiveEntry entry, long limit)
    {
        using var source = entry.Open();
        using var target = new MemoryStream();
        var buffer = new byte[81920];
        int read;
        while ((read = source.Read(buffer, 0, buffer.Length)) > 0)
        {
            if (target.Length + read > limit)
            {
                throw new InvalidDataException(TooBig);
            }

            target.Write(buffer, 0, read);
        }

        return target.ToArray();
    }

    /// <summary>UTF-8 si lo es; si no, la codificación de Europa occidental de las publicaciones antiguas.</summary>
    private static string Decode(byte[] content)
    {
        try
        {
            return new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true).GetString(content).TrimStart('\uFEFF');
        }
        catch (DecoderFallbackException)
        {
            return Encoding.Latin1.GetString(content);
        }
    }

    /// <summary>Nulo si la línea no es un lugar: la cabecera, el título de un país, una referencia «A = B» o una línea vacía.</summary>
    private static UnLocodeLine? ToLine(int number, IReadOnlyList<string> raw)
    {
        if (raw.Count < Columns)
        {
            return null;
        }

        var fields = raw.Select(f => f.Trim()).ToArray();
        var (change, country, location) = (fields[0], fields[1], fields[2]);
        if (change == "=" || location.Length == 0 || country == "Country")
        {
            return null;
        }

        var code = country + location;
        if (!CodePattern().IsMatch(code))
        {
            return new UnLocodeLine(number, null, null, "El código no tiene la forma de un UN/LOCODE.");
        }

        // UNECE anuncia en «Change», y no en el estado, el código que retirará: hasta entonces no sirve en documentos (RN-GEO-08).
        if (change == "X")
        {
            fields[6] = UneceStatus.Xx.Name;
        }

        var error = CheckRow(fields);
        if (error is null && HeldUneceStatus.Describe(fields[6]) is not null)
        {
            return new UnLocodeLine(number, code, null, null) { HeldStatus = fields[6] };
        }

        return new UnLocodeLine(number, code, error is null ? ToPort(code, fields) : null, error);
    }

    private static string? CheckRow(string[] f)
    {
        (bool Invalid, string Error)[] rules =
        [
            (f[3].Length is 0 or > MaxNameLength, "El nombre falta o pasa de 200 caracteres."),
            (GeographyLiterals.Find<UneceStatus>(f[6]) is null && HeldUneceStatus.Describe(f[6]) is null, $"MDM no conoce el estado UNECE «{Shorten(f[6])}»."),
            (f[7].Any(c => c != '-' && TradeFunction.Find(c) is null), $"MDM no conoce alguna función de «{Shorten(f[7])}»."),
        ];
        return Array.Find(rules, r => r.Invalid).Error;
    }

    private static PublishedPort ToPort(string code, string[] f)
    {
        var (latitude, longitude) = PointOf(f[10]);
        return new PublishedPort(code, f[3], string.Concat(f[7].Where(c => c != '-').Distinct().Order()), f[6])
        {
            PlainName = PlainNameOf(f[3], f[4]),
            StatusDate = DateOf(f[8]),
            Iata = IataPattern().IsMatch(f[9]) ? f[9] : null,
            Latitude = latitude,
            Longitude = longitude,
        };
    }

    private static string? PlainNameOf(string name, string plain) =>
        plain.Length is 0 or > MaxNameLength || GeographyText.NormalizeName(plain) == GeographyText.NormalizeName(name) ? null : plain;

    /// <summary>«0401» es enero de 2004: año y mes. Los años de dos cifras desde 80 son del siglo pasado; UN/LOCODE nació en 1981.</summary>
    private static DateOnly? DateOf(string raw)
    {
        if (raw.Length != 4 || !int.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out var value) || value % 100 is < 1 or > 12)
        {
            return null;
        }

        var year = value / 100;
        return new DateOnly(year >= 80 ? 1900 + year : 2000 + year, value % 100, 1);
    }

    /// <summary>«1203S 07709W»: grados y minutos, así que el punto acierta con la localidad, no con el muelle.</summary>
    private static (decimal? Latitude, decimal? Longitude) PointOf(string raw)
    {
        var match = CoordinatesPattern().Match(raw);
        if (!match.Success)
        {
            return (null, null);
        }

        var latitude = Degrees(match.Groups["latD"].Value, match.Groups["latM"].Value) * (match.Groups["latH"].Value == "S" ? -1 : 1);
        var longitude = Degrees(match.Groups["lonD"].Value, match.Groups["lonM"].Value) * (match.Groups["lonH"].Value == "W" ? -1 : 1);
        return Math.Abs(latitude) <= 90 && Math.Abs(longitude) <= 180 ? (latitude, longitude) : (null, null);
    }

    private static decimal Degrees(string degrees, string minutes) =>
        Math.Round(int.Parse(degrees, CultureInfo.InvariantCulture) + (int.Parse(minutes, CultureInfo.InvariantCulture) / 60m), 6);

    private static string Shorten(string value) => value.Length <= 20 ? value : value[..20] + "…";
}

/// <summary>
/// Estados que UNECE publica y la base todavía no admite: guardarlos pide una migración (G-760). Los significados son los de
/// <c>status-indicators.csv</c> del conjunto <c>datahub.io/core/un-locode</c>; la Recomendación 16 vigente no los define.
/// </summary>
public static class HeldUneceStatus
{
    /// <summary>Cómo se nombra en un aviso, o nulo si no es uno de ellos.</summary>
    public static string? Describe(string status) => status switch
    {
        "" => "sin estado UNECE",
        "RR" => "con el estado UNECE «RR» (solicitud rechazada)",
        "QQ" => "con el estado UNECE «QQ» (entrada original sin verificar desde su fecha de alta)",
        "UR" => "con el estado UNECE «UR» (incluida a pedido de un usuario, sin aprobación oficial)",
        _ => null,
    };
}

/// <summary>CSV de RFC 4180: comas, comillas dobles y saltos de línea dentro de las comillas.</summary>
internal sealed class CsvText
{
    private readonly string _text;
    private int _position;
    private int _line = 1;

    private CsvText(string text)
    {
        _text = text;
    }

    /// <summary>Cada fila con el número de la línea en que empieza.</summary>
    public static IEnumerable<(int Line, IReadOnlyList<string> Fields)> Read(string text) => new CsvText(text).Rows();

    private IEnumerable<(int Line, IReadOnlyList<string> Fields)> Rows()
    {
        while (_position < _text.Length)
        {
            var start = _line;
            var fields = new List<string> { ReadField() };
            while (Skip(','))
            {
                fields.Add(ReadField());
            }

            Skip('\r');
            Skip('\n');
            _line++;
            yield return (start, fields);
        }
    }

    private bool Skip(char expected)
    {
        var found = _position < _text.Length && _text[_position] == expected;
        _position += found ? 1 : 0;
        return found;
    }

    private string ReadField()
    {
        if (!Skip('"'))
        {
            return ReadPlain();
        }

        var value = new StringBuilder();
        do
        {
            value.Append(ReadQuotedRun());
        }
        while (Skip('"') && value.Append('"').Length > 0);

        // Lo que quede hasta la coma no es CSV válido: se descarta para no perder el resto de la fila.
        ReadPlain();
        return value.ToString();
    }

    /// <summary>Hasta las comillas siguientes, que consume.</summary>
    private string ReadQuotedRun()
    {
        var end = _text.IndexOf('"', _position);
        var run = end < 0 ? _text[_position..] : _text[_position..end];
        _position = end < 0 ? _text.Length : end + 1;
        _line += run.Count(c => c == '\n');
        return run;
    }

    private string ReadPlain()
    {
        var length = _text.AsSpan(_position).IndexOfAny(',', '\n', '\r');
        var value = length < 0 ? _text[_position..] : _text.Substring(_position, length);
        _position += value.Length;
        return value;
    }
}

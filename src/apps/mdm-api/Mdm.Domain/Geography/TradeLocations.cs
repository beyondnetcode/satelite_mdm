namespace Mdm.Domain.Geography;

/// <summary>Función de un lugar en UN/LOCODE. El nombre es el literal del contrato y <see cref="Code"/> el carácter que publica UNECE.</summary>
public sealed class TradeFunction : DomainEnumeration
{
    public static readonly TradeFunction NotOfficial = new(0, "NOT_OFFICIAL", '0');
    public static readonly TradeFunction Seaport = new(1, "SEAPORT", '1');
    public static readonly TradeFunction Rail = new(2, "RAIL", '2');
    public static readonly TradeFunction Road = new(3, "ROAD", '3');
    public static readonly TradeFunction Airport = new(4, "AIRPORT", '4');
    public static readonly TradeFunction Postal = new(5, "POSTAL", '5');
    public static readonly TradeFunction Multimodal = new(6, "MULTIMODAL", '6');
    public static readonly TradeFunction FixedTransport = new(7, "FIXED_TRANSPORT", '7');
    public static readonly TradeFunction InlandWaterway = new(8, "INLAND_WATERWAY", '8');
    public static readonly TradeFunction SpecialEconomicZone = new(9, "SPECIAL_ECONOMIC_ZONE", 'A');
    public static readonly TradeFunction BorderCrossing = new(10, "BORDER_CROSSING", 'B');

    private TradeFunction(int id, string name, char code) : base(id, name)
    {
        Code = code;
    }

    public char Code { get; }

    /// <summary>Un paso de frontera o un lugar no oficial no bastan para usar el código en un documento (RN-GEO-08).</summary>
    public bool CountsForDocuments => this != NotOfficial && this != BorderCrossing;

    /// <summary>La función de ese carácter, o nulo si UNECE no la define.</summary>
    public static TradeFunction? Find(char code) => GetAll<TradeFunction>().FirstOrDefault(f => f.Code == code);

    /// <summary>Los literales de una lista de caracteres: «134» son puerto, carretera y aeropuerto.</summary>
    public static IReadOnlyList<string> NamesOf(IEnumerable<char> codes)
    {
        ArgumentNullException.ThrowIfNull(codes);
        return [.. codes.Order().Select(c => Find(c)?.Name ?? throw new InvalidOperationException($"Función UNECE desconocida: {c}."))];
    }
}

/// <summary>
/// Estado de un código en UN/LOCODE. Su nombre es el código de dos letras de UNECE. Algunos lugares se publican sin estado. Los significados de
/// RR, QQ y UR son los de <c>status-indicators.csv</c> del conjunto <c>datahub.io/core/un-locode</c>; la Recomendación 16 vigente no los define.
/// </summary>
public sealed class UneceStatus : DomainEnumeration
{
    public static readonly UneceStatus Am = new(1, "AM", isUsable: true);
    public static readonly UneceStatus Rl = new(2, "RL", isUsable: true);
    public static readonly UneceStatus Rq = new(3, "RQ", isUsable: false);
    public static readonly UneceStatus Xx = new(4, "XX", isUsable: false);
    public static readonly UneceStatus Aa = new(5, "AA", isUsable: true);
    public static readonly UneceStatus Ac = new(6, "AC", isUsable: true);
    public static readonly UneceStatus Af = new(7, "AF", isUsable: true);
    public static readonly UneceStatus Ai = new(8, "AI", isUsable: true);
    public static readonly UneceStatus As = new(9, "AS", isUsable: true);
    public static readonly UneceStatus Aq = new(10, "AQ", isUsable: true);
    public static readonly UneceStatus Rn = new(11, "RN", isUsable: false);

    /// <summary>Solicitud rechazada.</summary>
    public static readonly UneceStatus Rr = new(12, "RR", isUsable: false);

    /// <summary>Entrada original sin verificar desde su fecha de alta.</summary>
    public static readonly UneceStatus Qq = new(13, "QQ", isUsable: false);

    /// <summary>Incluida a pedido de un usuario, sin aprobación oficial.</summary>
    public static readonly UneceStatus Ur = new(14, "UR", isUsable: false);

    private UneceStatus(int id, string name, bool isUsable) : base(id, name)
    {
        IsUsable = isUsable;
    }

    /// <summary>¿Sirve en un documento de comercio? Un código solicitado, rechazado o por retirar, no (RN-GEO-08, supuesto de G-628).</summary>
    public bool IsUsable { get; }

    public static IReadOnlyList<string> UsableCodes { get; } = [.. GetAll<UneceStatus>().Where(s => s.IsUsable).Select(s => s.Name)];
}

/// <summary>De dónde salió un lugar de comercio: de una importación aplicada o de un alta a mano.</summary>
public sealed class TradeOrigin : DomainEnumeration
{
    public static readonly TradeOrigin Unece = new(1, "Unece");
    public static readonly TradeOrigin Manual = new(2, "Manual");

    private TradeOrigin(int id, string name) : base(id, name)
    {
    }
}

/// <summary>El código de lugar de UNECE: su esquema, su fuente y cuándo sirve en un documento.</summary>
public static class UnLocode
{
    public const string Scheme = "UN-LOCODE";
    public const string Source = "UNECE";

    /// <summary>RN-GEO-08: el lugar está activo, UNECE aprobó el código y tiene una función de comercio. Sin estado, no consta que lo aprobara.</summary>
    public static bool IsUsableInTradeDocuments(PlaceStatus status, UneceStatus? uneceStatus, IEnumerable<char> functions)
    {
        ArgumentNullException.ThrowIfNull(status);
        return status == PlaceStatus.Active && uneceStatus is { IsUsable: true } && functions.Any(c => TradeFunction.Find(c)?.CountsForDocuments ?? false);
    }
}

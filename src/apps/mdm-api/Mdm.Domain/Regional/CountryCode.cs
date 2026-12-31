using System.Collections.Frozen;

namespace Mdm.Domain.Regional;

/// <summary>
/// Código ISO 3166-1 alfa-2 de un país: lo único que la configuración regional comparte con Geografía (D-070). No apunta a
/// ningún lugar del maestro; por eso se comprueba contra la norma y no contra los países cargados.
/// </summary>
public sealed class CountryCode : StringValueObject
{
    public const int Length = 2;

    /// <summary>Los 249 códigos asignados por ISO 3166-1.</summary>
    private static readonly FrozenSet<string> Assigned = (
        "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ "
        + "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR "
        + "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP "
        + "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT "
        + "MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW "
        + "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ "
        + "UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW").Split(' ').ToFrozenSet(StringComparer.Ordinal);

    private CountryCode(string value) : base(value)
    {
    }

    /// <summary>Cuántos países reconoce la norma.</summary>
    public static int Count => Assigned.Count;

    /// <summary>El país con ese código exacto, o <c>null</c> si ISO 3166-1 no lo asigna.</summary>
    public static CountryCode? Find(string? value) =>
        value is not null && IsAssigned(value) ? new CountryCode(value) : null;

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new CountryCodeValidator(this));
    }

    internal static bool IsAssigned(string value) => Assigned.Contains(value);
}

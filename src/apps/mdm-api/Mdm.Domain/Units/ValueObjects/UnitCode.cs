using System.Text.RegularExpressions;

namespace Mdm.Domain.Units;

/// <summary>Código de una unidad, normalizado: «pie cubico» y «PIE-CUBICO» son <c>PIE_CUBICO</c>.</summary>
public sealed partial class UnitCode : StringValueObject
{
    private UnitCode(string value) : base(value)
    {
    }

    public static UnitCode Create(string? value) => new(Separators().Replace((value ?? string.Empty).Trim().ToUpperInvariant(), "_"));

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new UnitCodeValidator(this));
    }

    [GeneratedRegex(@"[\s-]+", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Separators();
}

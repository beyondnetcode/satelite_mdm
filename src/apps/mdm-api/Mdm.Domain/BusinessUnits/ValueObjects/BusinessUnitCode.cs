using System.Text.RegularExpressions;

namespace Mdm.Domain.BusinessUnits;

/// <summary>Código de una unidad de negocio, normalizado: «contenedores vacios» y «CONTENEDORES-VACIOS» son <c>CONTENEDORES_VACIOS</c>.</summary>
public sealed partial class BusinessUnitCode : StringValueObject
{
    private BusinessUnitCode(string value) : base(value)
    {
    }

    public static BusinessUnitCode Create(string? value) => new(Separators().Replace((value ?? string.Empty).Trim().ToUpperInvariant(), "_"));

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new BusinessUnitCodeValidator(this));
    }

    [GeneratedRegex(@"[\s-]+", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Separators();
}

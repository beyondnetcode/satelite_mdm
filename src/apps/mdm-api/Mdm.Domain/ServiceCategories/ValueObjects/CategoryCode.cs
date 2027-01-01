using System.Text.RegularExpressions;

namespace Mdm.Domain.ServiceCategories;

/// <summary>Código de una categoría, normalizado: «carga suelta» y «CARGA-SUELTA» son <c>CARGA_SUELTA</c>.</summary>
public sealed partial class CategoryCode : StringValueObject
{
    private CategoryCode(string value) : base(value)
    {
    }

    public static CategoryCode Create(string? value) => new(Separators().Replace((value ?? string.Empty).Trim().ToUpperInvariant(), "_"));

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new CategoryCodeValidator(this));
    }

    [GeneratedRegex(@"[\s-]+", RegexOptions.None, matchTimeoutMilliseconds: 100)]
    private static partial Regex Separators();
}

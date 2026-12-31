namespace Mdm.Domain.Kernel.ValueObjects;

/// <summary>Regla de forma de un texto: obligatorio y con longitud máxima, con su código para cada fallo.</summary>
public sealed record TextRule(string PropertyName, int MaxLength, string RequiredCode, string TooLongCode)
{
    /// <summary>Longitud máxima de un código de catálogo o de un identificador.</summary>
    public const int CatalogCodeMaxLength = 50;

    /// <summary>El código del fallo de un texto obligatorio con longitud máxima; nulo si vale.</summary>
    internal string? Check(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return RequiredCode;
        }

        return value.Length > MaxLength ? TooLongCode : null;
    }
}

/// <summary>
/// Aplica una <see cref="TextRule"/> a un objeto de valor de texto. Un único validador por objeto
/// de valor, porque la shell descarta un segundo validador del mismo tipo.
/// </summary>
public sealed class TextRuleValidator : AbstractRuleValidator<ValueObject<string>>
{
    private readonly TextRule _rule;

    public TextRuleValidator(ValueObject<string> subject, TextRule rule) : base(subject)
    {
        _rule = rule;
    }

    public override void AddRules(RuleContext? context)
    {
        if (_rule.Check(Subject.GetValue()) is { } error)
        {
            AddBrokenRule(_rule.PropertyName, error);
        }
    }
}

namespace Mdm.Domain.Geography.Successions;

/// <summary>Lo que quien propone quiere añadir.</summary>
public sealed class SuccessionNote : StringValueObject
{
    public const int MaxLength = 500;

    private static readonly TextRule Rule = new(nameof(SuccessionNote), MaxLength, SuccessionErrors.NoteTooLong, SuccessionErrors.NoteTooLong);

    private SuccessionNote(string value) : base(value)
    {
    }

    /// <summary>Nulo si no se dio.</summary>
    public static SuccessionNote? CreateOptional(string? value) => string.IsNullOrWhiteSpace(value) ? null : new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TextRuleValidator(this, Rule));
    }
}

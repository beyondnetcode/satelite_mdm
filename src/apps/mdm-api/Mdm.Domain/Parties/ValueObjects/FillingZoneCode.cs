namespace Mdm.Domain.Parties;

/// <summary>Código de una zona, normalizado como <see cref="Code"/> pero más corto.</summary>
public sealed class FillingZoneCode : StringValueObject
{
    public const int MaxLength = 50;

    private static readonly TextRule Rule = new(
        nameof(Code), MaxLength, DomainErrors.Validation.CodeRequired, DomainErrors.Validation.CodeTooLong);

    private FillingZoneCode(string value) : base(value)
    {
    }

    public static FillingZoneCode Create(string? value) => new(DomainGuards.NormalizeCode(value));

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TextRuleValidator(this, Rule));
    }
}

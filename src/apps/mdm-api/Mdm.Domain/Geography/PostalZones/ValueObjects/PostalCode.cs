namespace Mdm.Domain.Geography.PostalZones;

/// <summary>Código postal, ya normalizado con <see cref="PostalZone.NormalizeCode"/>. Su forma exacta la dice cada país.</summary>
public sealed class PostalCode : StringValueObject
{
    public const int MaxLength = PostalZone.MaxCode;

    private static readonly TextRule Rule = new(nameof(PostalCode), MaxLength, PostalZoneErrors.CodeInvalid, PostalZoneErrors.CodeInvalid);

    private PostalCode(string value) : base(value)
    {
    }

    public static PostalCode Create(string? value) => new(value ?? string.Empty);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TextRuleValidator(this, Rule));
    }
}

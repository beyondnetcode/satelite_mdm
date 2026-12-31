namespace Mdm.Domain.Kernel.ValueObjects;

/// <summary>Por qué se suspende, se reactiva, se cierra o se decide algo. Es opcional.</summary>
public sealed class LifecycleReason : StringValueObject
{
    /// <summary>Longitud máxima, también la de su columna en la pista de auditoría.</summary>
    public const int MaxLength = 500;

    private static readonly TextRule Rule = new(
        nameof(LifecycleReason), MaxLength, DomainErrors.Validation.ReasonRequired, DomainErrors.Validation.ReasonTooLong);

    private LifecycleReason(string value) : base(value)
    {
    }

    /// <summary>Sin espacios sobrantes; nulo si no se dio.</summary>
    public static LifecycleReason? CreateOptional(string? value) =>
        DomainGuards.NormalizeOptionalText(value) is { } text ? new LifecycleReason(text) : null;

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new TextRuleValidator(this, Rule));
    }
}

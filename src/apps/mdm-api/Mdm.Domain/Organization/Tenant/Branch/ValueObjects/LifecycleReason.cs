namespace Mdm.Domain.Organization.Tenant.Branch;

/// <summary>Por qué se desactiva, se reactiva o se cierra una sede. Es opcional.</summary>
public sealed class LifecycleReason : StringValueObject
{
    private static readonly TextRule Rule = new(
        nameof(LifecycleReason), BranchLifecycleEntry.ReasonMaxLength, DomainErrors.Validation.ReasonRequired, DomainErrors.Validation.ReasonTooLong);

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

namespace Mdm.Domain.Kernel.Validators;

/// <summary>El «hasta» no es anterior al «desde».</summary>
internal sealed class ValidityValidator(ValueObject<Validity> subject) : AbstractRuleValidator<ValueObject<Validity>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var (from, to) = Subject.GetValue();
        if (to < from)
        {
            AddBrokenRule(nameof(Validity.To), DomainErrors.Validation.ValidToBeforeValidFrom);
        }
    }
}

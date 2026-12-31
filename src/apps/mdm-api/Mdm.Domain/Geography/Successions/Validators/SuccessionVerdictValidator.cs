namespace Mdm.Domain.Geography.Successions;

/// <summary>Quién decide y la longitud del motivo.</summary>
internal sealed class SuccessionVerdictValidator(ValueObject<SuccessionDecision> subject) : AbstractRuleValidator<ValueObject<SuccessionDecision>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var decision = Subject.GetValue();
        if (ReviewForm.Check(decision.DecidedBy, decision.Reason) is { } error)
        {
            AddBrokenRule(nameof(SuccessionDecision), error);
        }
    }
}

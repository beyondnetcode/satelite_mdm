namespace Mdm.Domain.Parties;

/// <summary>Esquema y valor informados y con su longitud.</summary>
internal sealed class NewClassificationValidator(ValueObject<NewClassification> subject) : AbstractRuleValidator<ValueObject<NewClassification>>(subject)
{
    private static readonly TextRule SchemeCodeRule = new(
        "SchemeCode", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.SchemeCodeRequired, PartyErrors.Validation.SchemeCodeTooLong);

    private static readonly TextRule ClassificationValueRule = new(
        "Value", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.ClassificationValueRequired, PartyErrors.Validation.ClassificationValueTooLong);

    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        var error = SchemeCodeRule.Check(data.SchemeCode)
            ?? ClassificationValueRule.Check(data.Value);
        if (error is not null)
        {
            AddBrokenRule(nameof(NewClassification), error);
        }
    }
}

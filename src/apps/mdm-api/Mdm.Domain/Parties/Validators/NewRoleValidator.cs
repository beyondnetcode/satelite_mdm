namespace Mdm.Domain.Parties;

/// <summary>Tipo informado, vigencia en orden y empresa identificada, si la hay.</summary>
internal sealed class NewRoleValidator(ValueObject<NewRole> subject) : AbstractRuleValidator<ValueObject<NewRole>>(subject)
{
    private static readonly TextRule RoleTypeCodeRule = new(
        "Type", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.RoleTypeCodeRequired, PartyErrors.Validation.RoleTypeCodeTooLong);

    public override void AddRules(RuleContext? context)
    {
        var (type, validity, company) = Subject.GetValue();
        var error = RoleTypeCodeRule.Check(type)
            ?? ValidityPeriod.Create(validity).FirstErrorCode()
            ?? (company == Guid.Empty ? DomainErrors.Validation.IdRequired : null);
        if (error is not null)
        {
            AddBrokenRule(nameof(NewRole), error);
        }
    }
}

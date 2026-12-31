namespace Mdm.Domain.ExternalSystems;

/// <summary>Lo que cruza el código con el origen: solo una sigla de la suite es de la suite.</summary>
internal sealed class ExternalSystemValidator(ExternalSystem subject) : AbstractRuleValidator<ExternalSystem>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (Subject.Data.Origin == SystemOrigin.INTERNAL && !ExternalSystemCodes.Suite.Contains(Subject.Code.GetValue()))
        {
            AddBrokenRule(nameof(ExternalSystemData.Origin), ExternalSystemErrors.InternalCodeUnknown);
        }
    }
}

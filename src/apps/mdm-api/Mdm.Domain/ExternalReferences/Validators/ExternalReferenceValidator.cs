namespace Mdm.Domain.ExternalReferences;

/// <summary>La clave está completa y dentro de su longitud, y apunta a un objeto.</summary>
internal sealed class ExternalReferenceValidator(ExternalReference subject) : AbstractRuleValidator<ExternalReference>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (ExternalReference.CheckForm(Subject.Key, Subject.Target) is { } error)
        {
            AddBrokenRule(nameof(ExternalReference.Key), error.Code);
        }
    }
}

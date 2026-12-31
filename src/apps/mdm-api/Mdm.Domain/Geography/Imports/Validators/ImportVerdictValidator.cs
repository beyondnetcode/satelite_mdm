namespace Mdm.Domain.Geography.Imports;

/// <summary>Quién decide y la longitud del motivo.</summary>
internal sealed class ImportVerdictValidator(ValueObject<ImportResolution> subject) : AbstractRuleValidator<ValueObject<ImportResolution>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var resolution = Subject.GetValue();
        if (ReviewForm.Check(resolution.DecidedBy, resolution.Reason) is { } error)
        {
            AddBrokenRule(nameof(ImportResolution), error);
        }
    }
}

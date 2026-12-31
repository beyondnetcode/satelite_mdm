namespace Mdm.Domain.Geography;

/// <summary>Código obligatorio; código y versión, con longitud máxima.</summary>
internal sealed class SourceReferenceValidator(ValueObject<SourceCitation> subject) : AbstractRuleValidator<ValueObject<SourceCitation>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var (code, version) = Subject.GetValue();
        if (string.IsNullOrWhiteSpace(code) || code.Length > SourceReference.MaxCode)
        {
            AddBrokenRule(nameof(SourceCitation.Code), DomainErrors.Validation.SourceCodeInvalid);
        }

        if (version?.Length > SourceReference.MaxVersion)
        {
            AddBrokenRule(nameof(SourceCitation.Version), DomainErrors.Validation.SourceVersionInvalid);
        }
    }
}

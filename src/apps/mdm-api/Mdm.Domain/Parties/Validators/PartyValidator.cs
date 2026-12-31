namespace Mdm.Domain.Parties;

/// <summary>Lo que cruza las partes de la Party: tiene un identificador primario sin vencer, y solo uno (<c>INV-PTY-03</c>).</summary>
internal sealed class PartyValidator(Party subject) : AbstractRuleValidator<Party>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var primaries = Subject.Identifiers.Count(i => i.IsPrimary && i.Validity.To is null);
        if (primaries != 1)
        {
            AddBrokenRule(nameof(Party.Identifiers), primaries == 0 ? PartyErrors.PrimaryRequired : PartyErrors.PrimaryExists);
        }
    }
}

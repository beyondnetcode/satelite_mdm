namespace Mdm.Domain.Geography.Successions;

/// <summary>
/// La fecha de efecto se da siempre. Que los participantes casen con el tipo no va aquí: es una regla de negocio (422), y la shell no
/// mira los objetos de valor si ya falló una regla del agregado, así que taparía un error de forma (400).
/// </summary>
internal sealed class SuccessionValidator(Succession subject) : AbstractRuleValidator<Succession>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        if (Subject.State.EffectiveOn == default)
        {
            AddBrokenRule(nameof(SuccessionState.EffectiveOn), SuccessionErrors.EffectiveOnRequired);
        }
    }
}

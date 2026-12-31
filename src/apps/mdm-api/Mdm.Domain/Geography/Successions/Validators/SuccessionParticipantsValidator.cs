using Mdm.Domain.Geography.Names;

namespace Mdm.Domain.Geography.Successions;

/// <summary>Entre 1 y 50 lugares; el nombre y el código nuevos, si vienen, con contenido.</summary>
internal sealed class SuccessionParticipantsValidator(ValueObject<IReadOnlyList<SuccessionParticipant>> subject)
    : AbstractRuleValidator<ValueObject<IReadOnlyList<SuccessionParticipant>>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var participants = Subject.GetValue();
        if (participants.Count is 0 or > Succession.MaxParticipants)
        {
            AddBrokenRule(nameof(SuccessionState.Participants), SuccessionErrors.ParticipantsCountInvalid);
        }

        if (participants.Any(p => p.NewOfficialName is not null && PlaceNames.CheckName(p.NewOfficialName) is not null))
        {
            AddBrokenRule(nameof(SuccessionParticipant.NewOfficialName), PlaceNameErrors.NameInvalid);
        }

        if (participants.Any(p => p.NewCode is { } code && (string.IsNullOrWhiteSpace(code.SchemeCode) || string.IsNullOrWhiteSpace(code.Value))))
        {
            AddBrokenRule(nameof(SuccessionParticipant.NewCode), SuccessionErrors.CodeInvalidFormat);
        }
    }
}

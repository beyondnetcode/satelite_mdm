namespace Mdm.Domain.Geography.Successions;

/// <summary>Los lugares que participan, con el dato nuevo de cada uno bien escrito. Que casen con el tipo lo dice <see cref="SuccessionRules"/>.</summary>
public sealed class SuccessionParticipants : ValueObject<IReadOnlyList<SuccessionParticipant>>
{
    private SuccessionParticipants(IReadOnlyList<SuccessionParticipant> value) : base(value)
    {
    }

    public static SuccessionParticipants Create(IReadOnlyList<SuccessionParticipant> value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new SuccessionParticipantsValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        return GetValue();
    }
}

namespace Mdm.Domain.Parties;

/// <summary>Razón social y nombre comercial con forma válida.</summary>
public sealed class PartyName : ValueObject<PartyNames>
{
    private PartyName(PartyNames value) : base(value)
    {
    }

    public static PartyName Create(PartyNames value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new PartyNamesValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

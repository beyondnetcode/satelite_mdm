namespace Mdm.Domain.Parties;

/// <summary>Identificador oficial con forma válida. Si su esquema lo admite lo dice el catálogo.</summary>
public sealed class PartyIdentifierCode : ValueObject<IdentifierKey>
{
    private PartyIdentifierCode(IdentifierKey value) : base(value)
    {
    }

    public static PartyIdentifierCode Create(IdentifierKey value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new IdentifierKeyValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

namespace Mdm.Domain.Parties;

/// <summary>Datos de una sede con forma válida.</summary>
public sealed class EstablishmentDetails : ValueObject<EstablishmentData>
{
    private EstablishmentDetails(EstablishmentData value) : base(value)
    {
    }

    public static EstablishmentDetails Create(EstablishmentData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new EstablishmentDataValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

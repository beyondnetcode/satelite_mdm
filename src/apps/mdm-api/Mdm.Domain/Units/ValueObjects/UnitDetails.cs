namespace Mdm.Domain.Units;

/// <summary>Datos de una unidad con forma válida.</summary>
public sealed class UnitDetails : ValueObject<UnitOfMeasureData>
{
    private UnitDetails(UnitOfMeasureData value) : base(value)
    {
    }

    public static UnitDetails Create(UnitOfMeasureData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new UnitDetailsValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

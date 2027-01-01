namespace Mdm.Domain.Parties;

/// <summary>Lo editable de una zona de llenado, con forma válida.</summary>
public sealed class FillingZoneDetails : ValueObject<FillingZoneData>
{
    private FillingZoneDetails(FillingZoneData value) : base(value)
    {
    }

    public static FillingZoneDetails Create(FillingZoneData value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new FillingZoneDataValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

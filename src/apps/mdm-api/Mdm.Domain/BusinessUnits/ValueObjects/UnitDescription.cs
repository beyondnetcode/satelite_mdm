namespace Mdm.Domain.BusinessUnits;

/// <summary>Descripción de una unidad de negocio, recortada. Opcional: vacía es que no tiene.</summary>
public sealed class UnitDescription : StringValueObject
{
    public const int MaxLength = 500;

    private UnitDescription(string value) : base(value)
    {
    }

    public static UnitDescription Create(string? value) => new(value?.Trim() ?? string.Empty);

    public string? OrNull() => GetValue() is { Length: > 0 } text ? text : null;

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new UnitDescriptionValidator(this));
    }
}

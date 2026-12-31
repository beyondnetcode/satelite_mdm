namespace Mdm.Domain.Geography.Imports;

/// <summary>Aprobación o rechazo de un lote, con quien decide y su motivo.</summary>
public sealed class ImportVerdict : ValueObject<ImportResolution>
{
    private ImportVerdict(ImportResolution value) : base(value)
    {
    }

    public static ImportVerdict Create(ImportResolution value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new ImportVerdictValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

namespace Mdm.Domain.Geography.Imports;

/// <summary>Una subida bien descrita. Que la fuente exista, el archivo se lea y no esté repetido lo dice la aplicación.</summary>
public sealed class ImportSubmission : ValueObject<ImportUpload>
{
    private ImportSubmission(ImportUpload value) : base(value)
    {
    }

    public static ImportSubmission Create(ImportUpload value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new ImportSubmissionValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}

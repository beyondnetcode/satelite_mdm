using Mdm.Domain.Parties;
using CountryCode = Mdm.Domain.Regional.CountryCode;

namespace Mdm.Domain.Geography.Imports;

/// <summary>Archivo con nombre y contenido, fuente y edición, fecha de corte, formato y, si viene, un país de ISO 3166-1.</summary>
internal sealed class ImportSubmissionValidator(ValueObject<ImportUpload> subject) : AbstractRuleValidator<ValueObject<ImportUpload>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var upload = Subject.GetValue();
        Check(nameof(ImportUpload.File), HasFile(upload.File) ? null : GeoImportErrors.FileRequired);
        Check(nameof(ImportUpload.SourceCode), SourceReference.Create(upload.SourceCode, upload.SourceVersion).FirstErrorCode());
        Check(nameof(ImportUpload.SourceVersion), string.IsNullOrWhiteSpace(upload.SourceVersion) ? DomainErrors.Validation.SourceVersionInvalid : null);
        Check(nameof(ImportUpload.DataCutoffDate), upload.DataCutoffDate == default ? GeoImportErrors.CutoffDateInvalid : null);
        Check(nameof(ImportUpload.Format), upload.Format is null ? GeoImportErrors.FormatInvalid : null);
        Check(nameof(ImportUpload.CountryCode), upload.CountryCode is { } country && CountryCode.Find(country) is null ? PartyErrors.Validation.CountryCodeInvalid : null);
    }

    private static bool HasFile(ImportFile file) => file.Content.Length > 0 && file.Name.Length is > 0 and <= ImportFile.MaxName;

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }
}

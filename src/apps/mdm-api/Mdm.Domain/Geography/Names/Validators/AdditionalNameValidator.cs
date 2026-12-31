namespace Mdm.Domain.Geography.Names;

/// <summary>Nombre, idioma, clase que se puede añadir, fuente y vigencia.</summary>
internal sealed class AdditionalNameValidator(ValueObject<PlaceNameEntry> subject) : AbstractRuleValidator<ValueObject<PlaceNameEntry>>(subject)
{
    public override void AddRules(RuleContext? context)
    {
        var entry = Subject.GetValue();
        Check(nameof(PlaceNameEntry.Name), PlaceNames.CheckName(entry.Name));
        Check(nameof(PlaceNameEntry.LanguageCode), PlaceNames.CheckLanguage(entry.LanguageCode));
        Check(nameof(PlaceNameEntry.Kind), PlaceNames.AddableKind(entry.Kind.Name) is null ? PlaceNameErrors.KindInvalid : null);
        Check(nameof(PlaceNameEntry.SourceCode), SourceReference.Create(entry.SourceCode, entry.SourceVersion).FirstErrorCode());
        Check(nameof(PlaceNameEntry.ValidTo), entry.ValidTo < entry.ValidFrom ? PlaceNameErrors.ValidToInvalid : null);
    }

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }
}

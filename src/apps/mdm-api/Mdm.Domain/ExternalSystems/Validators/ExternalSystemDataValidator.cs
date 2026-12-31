namespace Mdm.Domain.ExternalSystems;

/// <summary>
/// Primero lo que falta o no cabe y después los códigos de las entradas y a qué se aplican. Que no se repitan ni se quiten lo comprueba el
/// agregado.
/// </summary>
internal sealed class ExternalSystemDataValidator(ValueObject<ExternalSystemData> subject) : AbstractRuleValidator<ValueObject<ExternalSystemData>>(subject)
{
    public const int DescriptionMaxLength = 500;

    private static readonly TextRule NameRule = new(
        "Name", Name.MaxLength, DomainErrors.Validation.NameRequired, DomainErrors.Validation.NameTooLong);

    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        Check(nameof(data.Name), NameRule.Check(data.Name));
        Check(nameof(data.Description), data.Description?.Length > DescriptionMaxLength ? ExternalSystemErrors.Validation.DescriptionTooLong : null);
        Check(nameof(data.Instances), data.Instances.All(i => IsComplete(i.Code, i.Name)) ? null : ExternalSystemErrors.Validation.InstanceInvalid);
        Check(nameof(data.ObjectTypes), data.ObjectTypes.All(t => IsComplete(t.Code, t.Name)) ? null : ExternalSystemErrors.Validation.ObjectTypeInvalid);
        Check(nameof(data.Instances), data.Instances.All(i => ExternalSystemCodes.IsEntry(i.Code)) ? null : ExternalSystemErrors.InstanceCodeInvalid);
        Check(nameof(data.ObjectTypes), data.ObjectTypes.All(t => ExternalSystemCodes.IsEntry(t.Code)) ? null : ExternalSystemErrors.ObjectTypeCodeInvalid);
        Check(nameof(data.ObjectTypes), data.ObjectTypes.All(t => t.AppliesTo != ExternalObjectKinds.None) ? null : ExternalSystemErrors.AppliesToInvalid);
    }

    /// <summary>Un código más largo que el de cualquier maestro no es un código mal escrito: es una entrada mal formada.</summary>
    private static bool IsComplete(string code, string name) => code.Length is > 0 and <= Code.MaxLength && NameRule.Check(name) is null;

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }
}

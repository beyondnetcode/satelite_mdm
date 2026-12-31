namespace Mdm.Domain.ExternalSystems;

/// <summary>Código de un sistema externo, normalizado: «sap prd» y «SAP-PRD» son <c>SAP_PRD</c>.</summary>
public sealed class SystemCode : StringValueObject
{
    private SystemCode(string value) : base(value)
    {
    }

    public static SystemCode Create(string? value) => new(ExternalSystemCodes.NormalizeSystem(value));

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new SystemCodeValidator(this));
    }
}

namespace Mdm.Domain.Regional;

/// <summary>Códigos de error del catálogo de monedas (RS-05 a RS-08 de API-MDM-006). Son contrato: se añaden, no se renombran.</summary>
public static class CurrencyErrors
{
    /// <summary>El catálogo no tiene una moneda con ese código.</summary>
    public const string NotFound = "currency.not_found";

    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string CodeInvalid = "validation.currency_code_invalid";
        public const string NumericCodeInvalid = "validation.currency_numeric_code_invalid";
        public const string MinorUnitsInvalid = "validation.currency_minor_units_invalid";
    }

    // 409
    public const string CodeNotUnique = "currency.code_not_unique";
    public const string NumericCodeNotUnique = "currency.numeric_code_not_unique";

    /// <summary>Algún país la tiene en su configuración regional.</summary>
    public const string InUse = "currency.in_use";
    public const string AlreadyActive = "currency.already_active";
    public const string AlreadyInactive = "currency.already_inactive";
}

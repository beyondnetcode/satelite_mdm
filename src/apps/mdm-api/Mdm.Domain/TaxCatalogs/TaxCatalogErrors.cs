namespace Mdm.Domain.TaxCatalogs;

/// <summary>Códigos de error de los catálogos tributarios (SC-16 a SC-25 de API-MDM-004). Son contrato: se añaden, no se renombran.</summary>
public static class TaxCatalogErrors
{
    /// <summary>El catálogo no tiene ese código en ese país.</summary>
    public const string NotFound = "tax_catalog.not_found";

    // 422, solo de la detracción
    public const string RateInvalid = "detraction_code.rate_invalid";
    public const string RatesOverlap = "detraction_code.rates_overlap";

    /// <summary>Errores de forma (400).</summary>
    public static class Validation
    {
        public const string OfficialCodeRequired = "validation.official_code_required";
        public const string OfficialCodeTooLong = "validation.official_code_too_long";

        /// <summary>País y código oficial quedan fijos desde el alta.</summary>
        public const string FieldNotAllowed = "validation.field_not_allowed";
        public const string Required = "validation.required";
        public const string TooManyRates = "validation.out_of_range";
    }
}

/// <summary>Los que cada catálogo publica con su propio prefijo.</summary>
public sealed record TaxCatalogErrorSet(string Prefix)
{
    // 422
    public string CodeInvalid => Prefix + ".code_invalid";

    public string OfficialCodeInvalid => Prefix + ".official_code_invalid";

    public string CodeImmutable => Prefix + ".code_immutable";

    // 409
    public string CodeNotUnique => Prefix + ".code_not_unique";

    public string OfficialCodeNotUnique => Prefix + ".official_code_not_unique";

    public string AlreadyActive => Prefix + ".already_active";

    public string AlreadyInactive => Prefix + ".already_inactive";

    /// <summary>Ya consta quién lo contrastó y nada cambió desde entonces.</summary>
    public string AlreadyVerified => Prefix + ".already_verified";
}

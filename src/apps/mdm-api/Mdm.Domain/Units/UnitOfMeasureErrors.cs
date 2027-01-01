namespace Mdm.Domain.Units;

/// <summary>Códigos de error de las unidades de medida (SC-11 a SC-15 de API-MDM-004). Son contrato: se añaden, no se renombran.</summary>
public static class UnitOfMeasureErrors
{
    /// <summary>El catálogo no tiene una unidad con ese código.</summary>
    public const string NotFound = "unit_of_measure.not_found";

    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string UnEce20CodeInvalid = "validation.un_ece_20_code_invalid";

        /// <summary>A una entrada le falta un país de ISO 3166-1 o un código de 1 a 10 letras o dígitos.</summary>
        public const string TaxCodesInvalid = "validation.tax_codes_invalid";
        public const string TaxCodesDuplicate = "validation.tax_codes_duplicate";
        public const string DimensionInvalid = "validation.unit_dimension_invalid";

        /// <summary>No es un decimal mayor que cero, con hasta 13 enteros y 15 decimales.</summary>
        public const string FactorInvalid = "validation.unit_factor_invalid";
    }

    // 422
    public const string CodeInvalid = "unit_of_measure.code_invalid";
    public const string CodeImmutable = "unit_of_measure.code_immutable";

    /// <summary>Trae una equivalencia y su magnitud no tiene unidad de referencia.</summary>
    public const string NotConvertible = "unit_of_measure.not_convertible";

    /// <summary>La equivalencia es con una unidad que no es la de referencia de su magnitud.</summary>
    public const string ReferenceMismatch = "unit_of_measure.reference_mismatch";

    // 409
    public const string CodeNotUnique = "unit_of_measure.code_not_unique";
    public const string AlreadyActive = "unit_of_measure.already_active";
    public const string AlreadyInactive = "unit_of_measure.already_inactive";
}

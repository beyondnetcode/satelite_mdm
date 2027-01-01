namespace Mdm.Domain.BusinessUnits;

/// <summary>Códigos de error del catálogo de unidades de negocio (C-27 a C-31 y C-36 de API-MDM-002). Son contrato: se añaden, no se renombran.</summary>
public static class BusinessUnitErrors
{
    /// <summary>El catálogo no tiene una unidad con ese código.</summary>
    public const string NotFound = "business_unit.not_found";

    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string DescriptionTooLong = "validation.description_too_long";

        /// <summary>El cuerpo trae un dato que no cambia: el código de la unidad, o la unidad y el «desde» de una asignación.</summary>
        public const string FieldNotAllowed = "validation.field_not_allowed";
    }

    // 422
    public const string CodeInvalid = "business_unit.code_invalid";

    // 409
    public const string CodeDuplicate = "business_unit.code_duplicate";
    public const string AlreadyActive = "business_unit.already_active";
    public const string AlreadyInactive = "business_unit.already_inactive";
}

namespace Mdm.Domain.ServiceCategories;

/// <summary>Códigos de error de las categorías de servicio (SC-06 a SC-10 de API-MDM-004). Son contrato: se añaden, no se renombran.</summary>
public static class ServiceCategoryErrors
{
    /// <summary>El catálogo no tiene una categoría con ese código.</summary>
    public const string NotFound = "service_category.not_found";

    // 422
    public const string CodeInvalid = "service_category.code_invalid";
    public const string CodeImmutable = "service_category.code_immutable";

    // 409
    public const string CodeNotUnique = "service_category.code_not_unique";
    public const string AlreadyActive = "service_category.already_active";
    public const string AlreadyInactive = "service_category.already_inactive";
}

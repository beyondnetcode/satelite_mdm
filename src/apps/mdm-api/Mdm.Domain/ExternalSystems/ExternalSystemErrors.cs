namespace Mdm.Domain.ExternalSystems;

/// <summary>Códigos de error del catálogo de sistemas externos (API-MDM-002 §3.7). Son contrato: se añaden, no se renombran.</summary>
public static class ExternalSystemErrors
{
    /// <summary>El tenant no tiene un sistema con ese código.</summary>
    public const string NotFound = "external_system.not_found";

    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string DescriptionTooLong = "validation.description_too_long";

        /// <summary>A una instancia le falta el código o el nombre, o alguno pasa de su longitud.</summary>
        public const string InstanceInvalid = "validation.external_instance_invalid";

        /// <summary>Lo mismo, en un tipo de objeto.</summary>
        public const string ObjectTypeInvalid = "validation.external_object_type_invalid";
        public const string OriginInvalid = "validation.origin_invalid";

        /// <summary>Un sistema de la suite no deja de serlo, y otro no pasa a serlo.</summary>
        public const string OriginImmutable = "validation.origin_immutable";
    }

    // 422
    public const string CodeInvalid = "external_system.code_invalid";
    public const string InternalCodeUnknown = "external_system.internal_code_unknown";
    public const string InstanceCodeInvalid = "external_system.instance_code_invalid";
    public const string ObjectTypeCodeInvalid = "external_system.object_type_code_invalid";
    public const string AppliesToInvalid = "external_system.applies_to_invalid";
    public const string EntryRemoved = "external_system.entry_removed";
    public const string ObjectTypeRequired = "external_system.object_type_required";

    // 409
    public const string InstanceDuplicate = "external_system.instance_duplicate";
    public const string ObjectTypeDuplicate = "external_system.object_type_duplicate";
    public const string CodeDuplicate = "external_system.code_duplicate";
    public const string AlreadyActive = "external_system.already_active";
    public const string AlreadyInactive = "external_system.already_inactive";
}

/// <summary>Lo que impide referirse a un sistema del catálogo desde otro dato (422). Los comparten la ubicación y las referencias externas.</summary>
public static class ExternalReferenceErrors
{
    public const string SystemUnknown = "external_reference.system_unknown";
    public const string SystemInactive = "external_reference.system_inactive";
    public const string SystemNotReferenceable = "external_reference.system_not_referenceable";
}

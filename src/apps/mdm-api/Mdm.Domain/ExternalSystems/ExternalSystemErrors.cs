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

/// <summary>
/// Códigos de error de las referencias externas (X-01 a X-04 de API-MDM-002, S-22 a S-24 de API-MDM-004). Los del sistema los comparte la
/// ubicación. Son contrato: se añaden, no se renombran.
/// </summary>
public static class ExternalReferenceErrors
{
    /// <summary>El tenant no tiene una referencia con ese identificador, o es de otro servicio.</summary>
    public const string NotFound = "external_reference.not_found";

    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string SystemCodeRequired = "validation.system_code_required";
        public const string SystemCodeTooLong = "validation.system_code_too_long";
        public const string SystemInstanceTooLong = "validation.system_instance_too_long";
        public const string ExternalObjectTypeRequired = "validation.external_object_type_required";
        public const string ExternalObjectTypeTooLong = "validation.external_object_type_too_long";
        public const string ExternalKeyRequired = "validation.external_key_required";
        public const string ExternalKeyTooLong = "validation.external_key_too_long";
        public const string MdmObjectTypeInvalid = "validation.mdm_object_type_invalid";
        public const string MdmObjectFilterIncomplete = "validation.mdm_object_filter_incomplete";
        public const string SyncStatusInvalid = "validation.sync_status_invalid";
    }

    // 422
    public const string SystemUnknown = "external_reference.system_unknown";
    public const string SystemInactive = "external_reference.system_inactive";
    public const string SystemNotReferenceable = "external_reference.system_not_referenceable";

    /// <summary>El sistema declara instancias y no se dijo cuál.</summary>
    public const string InstanceRequired = "external_reference.instance_required";

    /// <summary>El sistema no tiene esa instancia, o no declara ninguna.</summary>
    public const string InstanceUnknown = "external_reference.instance_unknown";
    public const string InstanceInactive = "external_reference.instance_inactive";
    public const string ObjectTypeUnknown = "external_reference.object_type_unknown";
    public const string ObjectTypeInactive = "external_reference.object_type_inactive";

    /// <summary>Ese tipo de objeto no se aplica a lo que se vincula.</summary>
    public const string ObjectTypeNotApplicable = "external_reference.object_type_not_applicable";
    public const string TargetNotFound = "external_reference.target_not_found";

    // 409
    public const string TargetNotActive = "external_reference.target_not_active";

    /// <summary>La clave externa ya apunta a otro objeto o al mismo, aunque esté desvinculada (<c>INV-PTY-13</c>, <c>INV-SRV-11</c>).</summary>
    public const string KeyDuplicate = "external_reference.key_duplicate";
    public const string AlreadyUnlinked = "external_reference.already_unlinked";
}

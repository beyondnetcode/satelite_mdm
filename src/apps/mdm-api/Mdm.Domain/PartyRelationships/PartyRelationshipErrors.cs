namespace Mdm.Domain.PartyRelationships;

/// <summary>Códigos de error de las relaciones entre socios (R-01 a R-04 de API-MDM-002). Son contrato: se añaden, no se renombran.</summary>
public static class PartyRelationshipErrors
{
    /// <summary>El tenant no tiene una relación con ese identificador.</summary>
    public const string NotFound = "party_relationship.not_found";

    // 422
    public const string SelfReference = "party_relationship.self_reference";

    /// <summary>El catálogo no tiene ese tipo, o está inactivo.</summary>
    public const string KindUnknown = "party_relationship.kind_unknown";
    public const string PartyNotFound = "party_relationship.party_not_found";

    /// <summary>En un tipo jerárquico, un socio quedaría por encima de sí mismo.</summary>
    public const string Cycle = "party_relationship.cycle";

    /// <summary>El socio de ese extremo no tiene ninguno de los roles que el tipo le exige.</summary>
    public const string RoleRequired = "party_relationship.role_required";

    /// <summary>Lo tiene, pero no vigente cuando empezaría la relación.</summary>
    public const string RoleNotCurrent = "party_relationship.role_not_current";

    // 409
    public const string PartyNotActive = "party_relationship.party_not_active";
    public const string Overlap = "party_relationship.overlap";
    public const string AlreadyEnded = "party_relationship.already_ended";
}

/// <summary>Códigos de error de los tipos de relación (C-04, C-24 y C-25). Son contrato: se añaden, no se renombran.</summary>
public static class RelationshipKindErrors
{
    /// <summary>El catálogo no tiene un tipo con ese código.</summary>
    public const string NotFound = "relationship_kind.not_found";

    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string RoleTypeCodesRequired = "validation.role_type_codes_required";
        public const string RoleTypeCodesTooMany = "validation.role_type_codes_too_many";
        public const string RoleTypeCodesDuplicate = "validation.role_type_codes_duplicate";
    }

    // 422
    public const string RoleTypeUnknown = "relationship_kind.role_type_unknown";

    /// <summary>Ese extremo no puede quedar sin regla.</summary>
    public const string EndRuleRequired = "relationship_kind.end_rule_required";

    // 409
    public const string RoleTypeInactive = "relationship_kind.role_type_inactive";

    /// <summary>Hay relaciones vigentes, o que aún no empiezan, que dependen de un rol que se quita.</summary>
    public const string RoleInUse = "relationship_kind.role_in_use";
}

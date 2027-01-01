namespace Mdm.Domain.Parties;

/// <summary>Códigos de error de las unidades de negocio de una empresa del grupo (BU-01 a BU-06 de API-MDM-002). Son contrato: se añaden, no se renombran.</summary>
public static class PartyBusinessUnitErrors
{
    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string BusinessUnitCodeRequired = "validation.business_unit_code_required";
        public const string BusinessUnitCodeTooLong = "validation.business_unit_code_too_long";
        public const string ObservationsTooLong = "validation.observations_too_long";
        public const string TooManySystems = "validation.too_many_systems";
        public const string SystemCodeRequired = "validation.system_code_required";
        public const string SystemCodeTooLong = "validation.system_code_too_long";
        public const string SystemInstanceCodeTooLong = "validation.system_instance_code_too_long";

        /// <summary>El rol que la habilita termina: la asignación también necesita su «hasta» (<c>INV-PTY-29</c>).</summary>
        public const string ValidToRequired = "validation.valid_to_required";
    }

    // 422
    public const string BusinessUnitUnknown = "party_business_unit.business_unit_unknown";
    public const string BusinessUnitInactive = "party_business_unit.business_unit_inactive";
    public const string SystemUnknown = "party_business_unit.system_unknown";
    public const string SystemInactive = "party_business_unit.system_inactive";

    /// <summary>El sistema es de un cliente: no lo usa una unidad del grupo.</summary>
    public const string SystemNotAssignable = "party_business_unit.system_not_assignable";
    public const string SystemInstanceUnknown = "party_business_unit.system_instance_unknown";
    public const string SystemInstanceInactive = "party_business_unit.system_instance_inactive";
    public const string SystemDuplicate = "party_business_unit.system_duplicate";
    public const string SystemDateOutsideAssignment = "party_business_unit.system_date_outside_assignment";
    public const string ValidityOutsideRole = "party_business_unit.validity_outside_role";

    // 409
    public const string RoleRequired = "party_business_unit.role_required";
    public const string Overlap = "party_business_unit.overlap";
    public const string Ended = "party_business_unit.ended";
}

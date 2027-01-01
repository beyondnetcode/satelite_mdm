namespace Mdm.Domain.Services;

/// <summary>Códigos de error del servicio (API-MDM-004). Son contrato: se publican tal cual en <c>code</c>. Se añaden; no se renombran.</summary>
public static class ServiceErrors
{
    /// <summary>El servicio, o el uso, el tratamiento o la asociación que nombra la ruta, no existe en el tenant.</summary>
    public const string NotFound = "service.not_found";

    /// <summary>Tras la primera activación, lo que cambia el servicio lo hace quien aprueba (403).</summary>
    public const string ApproverRequired = "service.approver_required";

    /// <summary>Aprueba o rechaza quien dio de alta el servicio o quien pidió activarlo (403, ADR-0267 D7).</summary>
    public const string SelfApproval = "service.activation.self_approval";

    // 422
    public const string CodeInvalid = "service.code_invalid";
    public const string CategoryUnknown = "service.category_unknown";
    public const string UnitUnknown = "service.unit_of_measure_unknown";
    public const string ProfileUnknown = "service.additional_data_profile_unknown";
    public const string SupplierRoleOnlyPurchase = "service.usage.supplier_role_only_purchase";
    public const string SupplierRoleUnknown = "service.usage.supplier_role_type_unknown";
    public const string CountryUnsupported = "service.tax_treatment.country_unsupported";
    public const string AffectationUnknown = "service.tax_treatment.affectation_unknown";
    public const string DetractionUnknown = "service.tax_treatment.detraction_unknown";

    public const string AssignmentPartyUnknown = "service.usage_assignment.party_unknown";
    public const string AssignmentUnitUnknown = "service.usage_assignment.business_unit_unknown";
    public const string AssignmentUnitNotAssigned = "service.usage_assignment.business_unit_not_assigned";

    // 409
    public const string CodeNotUnique = "service.code_not_unique";
    public const string CategoryInactive = "service.category_inactive";
    public const string UnitInactive = "service.unit_of_measure_inactive";
    public const string ProfileInactive = "service.additional_data_profile_inactive";
    public const string UnitLocked = "service.unit_of_measure_locked";
    public const string ValidFromLocked = "service.valid_from_locked";
    public const string NotDraft = "service.not_draft";
    public const string NotActive = "service.not_active";
    public const string NotBlocked = "service.not_blocked";
    public const string Discontinued = "service.discontinued";
    public const string Discarded = "service.discarded";
    public const string ActivationPending = "service.activation.pending";
    public const string ActivationNotRequested = "service.activation.not_requested";
    public const string RequirementsUnmet = "service.activation.requirements_unmet";
    public const string UsageDuplicate = "service.usage.duplicate";
    public const string UsageLastOne = "service.usage.last_one";
    public const string UsageWasActivated = "service.usage.was_activated";
    public const string UsageAlreadyBlocked = "service.usage.already_blocked";
    public const string UsageNotBlocked = "service.usage.not_blocked";
    public const string SupplierRoleInactive = "service.usage.supplier_role_type_inactive";
    public const string AffectationInactive = "service.tax_treatment.affectation_inactive";
    public const string DetractionInactive = "service.tax_treatment.detraction_inactive";
    public const string TreatmentOverlap = "service.tax_treatment.overlap";
    public const string TreatmentAlreadyEnded = "service.tax_treatment.already_ended";
    public const string TreatmentLastCurrent = "service.tax_treatment.last_current";

    public const string AssignmentUnitInactive = "service.usage_assignment.business_unit_inactive";
    public const string AssignmentOverlap = "service.usage_assignment.overlap";
    public const string AssignmentAlreadyEnded = "service.usage_assignment.already_ended";

    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string InvoiceDescriptionTooLong = "validation.invoice_description_too_long";
        public const string CategoryRequired = "validation.category_required";
        public const string CategoryTooLong = "validation.category_too_long";
        public const string UnitRequired = "validation.unit_of_measure_required";
        public const string UnitTooLong = "validation.unit_of_measure_too_long";
        public const string ProfileTooLong = "validation.additional_data_profile_too_long";

        /// <summary>El <c>PUT</c> envía siempre la marca de servicio integral.</summary>
        public const string IntegratedRequired = "validation.required";
        public const string UsagesCount = "validation.usages_count";
        public const string UsageKindInvalid = "validation.usage_kind_invalid";
        public const string TreatmentsTooMany = "validation.too_many_items";
        public const string SupplierRoleTooLong = "validation.supplier_role_type_too_long";
        public const string AffectationRequired = "validation.tax_affectation_required";
        public const string AffectationTooLong = "validation.tax_affectation_too_long";
        public const string DetractionTooLong = "validation.detraction_code_too_long";
        public const string PartyIdRequired = "validation.party_id_required";
        public const string CommentTooLong = "validation.comment_too_long";
    }
}
